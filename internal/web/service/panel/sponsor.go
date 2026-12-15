package panel

import (
	"errors"
	"time"
)

// Sponsor represents a sponsor entry schema (disabled in ad-free build).
type Sponsor struct {
	ID     string            `json:"id" example:"acme-2026-10"`
	Name   string            `json:"name" example:"Acme VPS"`
	Enable *bool             `json:"enable,omitempty" example:"true"`
	Slots  []string          `json:"slots"`
	From   *time.Time        `json:"from,omitempty" example:"2026-10-01T00:00:00Z"`
	Until  time.Time         `json:"until" example:"2026-11-01T00:00:00Z"`
	Logo   string            `json:"logo,omitempty" example:"/sponsors/logo/acme.png"`
	Title  map[string]string `json:"title"`
	Text   map[string]string `json:"text"`
	Link   string            `json:"link" example:"https://acme.example/"`
}

// SponsorList represents an empty sponsor response in ad-free build.
type SponsorList struct {
	Contact  string    `json:"contact,omitempty"`
	Sponsors []Sponsor `json:"sponsors"`
}

// ErrSponsorLogoUnknown is always returned because sponsor fetching is disabled.
var ErrSponsorLogoUnknown = errors.New("unknown sponsor logo")

// GetSponsors always returns an empty list without making any outbound requests.
func (s *PanelService) GetSponsors() (*SponsorList, error) {
	return &SponsorList{Sponsors: []Sponsor{}}, nil
}

// GetSponsorLogo always returns ErrSponsorLogoUnknown without making any outbound requests.
func (s *PanelService) GetSponsorLogo(_ string) ([]byte, string, error) {
	return nil, "", ErrSponsorLogoUnknown
}
