package panel

import (
	"errors"
	"testing"
)

func TestSponsorsDisabledInAdFreeBuild(t *testing.T) {
	var svc PanelService
	list, err := svc.GetSponsors()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if list == nil || len(list.Sponsors) != 0 || list.Contact != "" {
		t.Fatalf("expected empty sponsor list, got %+v", list)
	}
	if _, _, err := svc.GetSponsorLogo("any.png"); !errors.Is(err, ErrSponsorLogoUnknown) {
		t.Fatalf("expected ErrSponsorLogoUnknown, got %v", err)
	}
}
