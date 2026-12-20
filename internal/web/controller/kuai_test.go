package controller

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestKuaiControllerConfigAndProxy(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const secretToken = "test-secret-token-123"
	pngStub := []byte("\x89PNG\r\n\x1a\nstub")

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+secretToken {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"ok":false,"error":"unauthorized"}`))
			return
		}
		switch r.URL.Path {
		case "/api/status":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true,"data":{"egress":{"ok":true,"ip":"1.2.3.4","loc":"SG"}}}`))
		case "/api/screenshot":
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(pngStub)
		case "/api/region":
			var body map[string]string
			_ = json.NewDecoder(r.Body).Decode(&body)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true,"data":{"switched_to":"` + body["region"] + `"}}`))
		case "/api/mode":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			w.Header().Set("Content-Type", "application/json")
			mode, _ := body["mode"].(string)
			_, _ = w.Write([]byte(`{"ok":true,"data":{"mode":"` + mode + `"}}`))
		case "/api/probe":
			w.Header().Set("Content-Type", "application/json")
			tgt := r.URL.Query().Get("target")
			if tgt == "" {
				tgt = "all"
			}
			_, _ = w.Write([]byte(`{"ok":true,"data":{"target":"` + tgt + `","sites":[{"id":"google","ok":true,"latency_ms":184.5}]}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer upstream.Close()

	cfgPath := filepath.Join(t.TempDir(), "kuai-ctrl.json")
	t.Setenv("KUAI_CTRL_CONFIG", cfgPath)
	t.Setenv("KUAI_CTRL_URL", "")
	t.Setenv("KUAI_CTRL_TOKEN", "")

	engine := gin.New()
	NewKuaiController(engine.Group("/panel/api/kuai"))

	// 1. Unconfigured config returns configured=false
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/panel/api/kuai/config", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"configured":false`) {
		t.Fatalf("unexpected unconfigured response: %d %s", rec.Code, rec.Body.String())
	}

	// 2. Save config and ensure raw token is never echoed back
	saveBody := []byte(`{"url":"` + upstream.URL + `","token":"` + secretToken + `"}`)
	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/panel/api/kuai/config", bytes.NewReader(saveBody))
	req.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"configured":true`) {
		t.Fatalf("save config failed: %d %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), secretToken) {
		t.Fatalf("save config leaked secret token in response")
	}

	// 3. Status proxy returns upstream data
	rec = httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/panel/api/kuai/status", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"loc":"SG"`) {
		t.Fatalf("status proxy failed: %d %s", rec.Code, rec.Body.String())
	}

	// 4. Screenshot streams PNG bytes
	rec = httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/panel/api/kuai/screenshot", nil))
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), pngStub) {
		t.Fatalf("screenshot proxy failed: %d %q", rec.Code, rec.Body.Bytes())
	}

	// 5. Region switch normalizes uppercase and proxies
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/panel/api/kuai/region", strings.NewReader(`{"region":"jp"}`))
	req.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"switched_to":"JP"`) {
		t.Fatalf("region proxy failed: %d %s", rec.Code, rec.Body.String())
	}

	// 6. Mode switch validates and proxies
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/panel/api/kuai/mode", strings.NewReader(`{"mode":"full_speed"}`))
	req.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"mode":"full_speed"`) {
		t.Fatalf("mode proxy failed: %d %s", rec.Code, rec.Body.String())
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/panel/api/kuai/mode", strings.NewReader(`{"mode":"invalid"}`))
	req.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(rec, req)
	if !strings.Contains(rec.Body.String(), `"success":false`) {
		t.Fatalf("expected invalid mode rejection, got: %d %s", rec.Code, rec.Body.String())
	}

	// 7. Probe proxies both full and single-target checks
	rec = httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/panel/api/kuai/probe?target=google", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"target":"google"`) {
		t.Fatalf("probe proxy failed: %d %s", rec.Code, rec.Body.String())
	}
}
