package controller

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/config"

	"github.com/gin-gonic/gin"
)

type kuaiCtrlConfig struct {
	URL   string `json:"url"`
	Token string `json:"token"`
}

// KuaiController proxies authenticated panel requests to an internal kuai-ctrl
// daemon (LetsVPN sidecar controller) without exposing the sidecar publicly.
type KuaiController struct {
	mu     sync.RWMutex
	client *http.Client
}

func NewKuaiController(g *gin.RouterGroup) *KuaiController {
	a := &KuaiController{
		client: &http.Client{
			Timeout: 75 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
	g.GET("/config", a.getConfig)
	g.POST("/config", a.saveConfig)
	g.GET("/status", a.status)
	g.GET("/probe", a.probe)
	g.GET("/screenshot", a.screenshot)
	g.POST("/region", a.switchRegion)
	g.POST("/mode", a.switchMode)
	g.POST("/action", a.action)
	g.POST("/click", a.click)
	g.POST("/scroll", a.scroll)
	return a
}

func kuaiConfigPath() string {
	if p := strings.TrimSpace(os.Getenv("KUAI_CTRL_CONFIG")); p != "" {
		return p
	}
	return filepath.Join(config.GetDBFolderPath(), "kuai-ctrl.json")
}

func (a *KuaiController) loadConfig() (kuaiCtrlConfig, string) {
	if envURL := strings.TrimSpace(os.Getenv("KUAI_CTRL_URL")); envURL != "" {
		return kuaiCtrlConfig{
			URL:   strings.TrimRight(envURL, "/"),
			Token: strings.TrimSpace(os.Getenv("KUAI_CTRL_TOKEN")),
		}, "env"
	}
	a.mu.RLock()
	defer a.mu.RUnlock()
	raw, err := os.ReadFile(kuaiConfigPath())
	if err != nil {
		return kuaiCtrlConfig{}, "none"
	}
	var cfg kuaiCtrlConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return kuaiCtrlConfig{}, "none"
	}
	cfg.URL = strings.TrimRight(strings.TrimSpace(cfg.URL), "/")
	cfg.Token = strings.TrimSpace(cfg.Token)
	if cfg.URL == "" {
		return kuaiCtrlConfig{}, "none"
	}
	return cfg, "file"
}

func validateKuaiURL(raw string) (string, error) {
	trimmed := strings.TrimRight(strings.TrimSpace(raw), "/")
	if trimmed == "" {
		return "", errors.New("controller URL is required")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return "", fmt.Errorf("invalid URL: %w", err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return "", errors.New("URL scheme must be http or https")
	}
	if u.Host == "" {
		return "", errors.New("URL host is required")
	}
	return u.Scheme + "://" + u.Host, nil
}

func (a *KuaiController) getConfig(c *gin.Context) {
	cfg, src := a.loadConfig()
	jsonObj(c, gin.H{
		"configured": cfg.URL != "" && cfg.Token != "",
		"url":        cfg.URL,
		"hasToken":   cfg.Token != "",
		"source":     src,
	}, nil)
}

func (a *KuaiController) saveConfig(c *gin.Context) {
	var req kuaiCtrlConfig
	if err := c.ShouldBindJSON(&req); err != nil {
		jsonMsg(c, "Invalid request body", err)
		return
	}
	cleanURL, err := validateKuaiURL(req.URL)
	if err != nil {
		jsonMsg(c, err.Error(), err)
		return
	}
	existing, _ := a.loadConfig()
	token := strings.TrimSpace(req.Token)
	if token == "" {
		token = existing.Token
	}
	if token == "" {
		err := errors.New("controller token is required")
		jsonMsg(c, err.Error(), err)
		return
	}
	cfg := kuaiCtrlConfig{URL: cleanURL, Token: token}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		jsonMsg(c, "Failed to encode config", err)
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	p := kuaiConfigPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		jsonMsg(c, "Failed to create config directory", err)
		return
	}
	if err := os.WriteFile(p, data, 0o600); err != nil {
		jsonMsg(c, "Failed to save config", err)
		return
	}
	jsonMsgObj(c, "Saved LetsVPN controller settings", gin.H{
		"configured": true,
		"url":        cfg.URL,
		"hasToken":   true,
		"source":     "file",
	}, nil)
}

func (a *KuaiController) proxyJSON(c *gin.Context, method, path string, payload any, timeout time.Duration) {
	cfg, _ := a.loadConfig()
	if cfg.URL == "" || cfg.Token == "" {
		pureJsonMsg(c, http.StatusOK, false, "LetsVPN controller is not configured")
		return
	}
	var bodyReader io.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			jsonMsg(c, "Failed to encode payload", err)
			return
		}
		bodyReader = bytes.NewReader(b)
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, cfg.URL+path, bodyReader)
	if err != nil {
		jsonMsg(c, "Failed to build upstream request", err)
		return
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := a.client.Do(req)
	if err != nil {
		pureJsonMsg(c, http.StatusOK, false, "Failed to reach LetsVPN controller: "+err.Error())
		return
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		pureJsonMsg(c, http.StatusOK, false, "Failed to read controller response: "+err.Error())
		return
	}
	var envelope struct {
		OK    bool            `json:"ok"`
		Data  json.RawMessage `json:"data"`
		Error string          `json:"error"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil {
		pureJsonMsg(c, http.StatusOK, false, fmt.Sprintf("Controller returned HTTP %d", resp.StatusCode))
		return
	}
	if !envelope.OK {
		msg := envelope.Error
		if msg == "" {
			msg = fmt.Sprintf("Controller error (HTTP %d)", resp.StatusCode)
		}
		pureJsonMsg(c, http.StatusOK, false, msg)
		return
	}
	var obj any
	if len(envelope.Data) > 0 {
		_ = json.Unmarshal(envelope.Data, &obj)
	}
	jsonObj(c, obj, nil)
}

func (a *KuaiController) status(c *gin.Context) {
	path := "/api/status"
	if c.Query("fast") == "1" {
		path += "?fast=1"
	}
	a.proxyJSON(c, http.MethodGet, path, nil, 15*time.Second)
}

func (a *KuaiController) probe(c *gin.Context) {
	path := "/api/probe"
	target := strings.ToLower(strings.TrimSpace(c.Query("target")))
	if target != "" {
		switch target {
		case "ali", "google", "github", "youtube":
			path += "?target=" + target
		default:
			jsonMsg(c, "Unsupported probe target", errors.New("unsupported probe target"))
			return
		}
	}
	a.proxyJSON(c, http.MethodGet, path, nil, 18*time.Second)
}

func (a *KuaiController) screenshot(c *gin.Context) {
	cfg, _ := a.loadConfig()
	if cfg.URL == "" || cfg.Token == "" {
		c.AbortWithStatus(http.StatusServiceUnavailable)
		return
	}
	crop := "1"
	if c.Query("crop") == "0" {
		crop = "0"
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, cfg.URL+"/api/screenshot?crop="+crop, nil)
	if err != nil {
		c.AbortWithStatus(http.StatusInternalServerError)
		return
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	resp, err := a.client.Do(req)
	if err != nil {
		c.AbortWithStatus(http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		c.AbortWithStatus(http.StatusBadGateway)
		return
	}
	pngBytes, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		c.AbortWithStatus(http.StatusBadGateway)
		return
	}
	c.Header("Cache-Control", "no-store")
	if v := resp.Header.Get("X-Image-Size"); v != "" {
		c.Header("X-Image-Size", v)
	}
	c.Data(http.StatusOK, "image/png", pngBytes)
}

func (a *KuaiController) switchRegion(c *gin.Context) {
	var req struct {
		Region string `json:"region"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		jsonMsg(c, "Invalid region payload", err)
		return
	}
	req.Region = strings.ToUpper(strings.TrimSpace(req.Region))
	if req.Region == "" {
		jsonMsg(c, "Region is required", errors.New("region is required"))
		return
	}
	a.proxyJSON(c, http.MethodPost, "/api/region", req, 70*time.Second)
}

func (a *KuaiController) switchMode(c *gin.Context) {
	var req struct {
		Mode      string `json:"mode"`
		Reconnect *bool  `json:"reconnect,omitempty"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		jsonMsg(c, "Invalid mode payload", err)
		return
	}
	req.Mode = strings.ToLower(strings.TrimSpace(req.Mode))
	if req.Mode != "full_speed" && req.Mode != "full_mask" {
		jsonMsg(c, "Unsupported mode", errors.New("mode must be full_speed or full_mask"))
		return
	}
	reconnect := true
	if req.Reconnect != nil {
		reconnect = *req.Reconnect
	}
	a.proxyJSON(c, http.MethodPost, "/api/mode", gin.H{
		"mode":      req.Mode,
		"reconnect": reconnect,
	}, 70*time.Second)
}

func (a *KuaiController) action(c *gin.Context) {
	var req struct {
		Action string `json:"action"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		jsonMsg(c, "Invalid action payload", err)
		return
	}
	a.proxyJSON(c, http.MethodPost, "/api/action", req, 60*time.Second)
}

func (a *KuaiController) click(c *gin.Context) {
	var req struct {
		X       int  `json:"x"`
		Y       int  `json:"y"`
		Cropped bool `json:"cropped"`
	}
	req.Cropped = true
	if err := c.ShouldBindJSON(&req); err != nil {
		jsonMsg(c, "Invalid click payload", err)
		return
	}
	a.proxyJSON(c, http.MethodPost, "/api/click", req, 15*time.Second)
}

func (a *KuaiController) scroll(c *gin.Context) {
	var req struct {
		X       int  `json:"x"`
		Y       int  `json:"y"`
		Delta   int  `json:"delta"`
		Cropped bool `json:"cropped"`
	}
	req.X = 412
	req.Y = 334
	req.Cropped = true
	if err := c.ShouldBindJSON(&req); err != nil {
		jsonMsg(c, "Invalid scroll payload", err)
		return
	}
	a.proxyJSON(c, http.MethodPost, "/api/scroll", req, 15*time.Second)
}
