"""Serve the bundled dashboard card and load it on every dashboard.

The card lives in this package (not a separate HACS plugin) so installing the
integration is enough to get it. Its source is in the repo's `frontend/`.
"""

from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant, callback
from homeassistant.loader import async_get_integration
from homeassistant.setup import async_when_setup

from .const import DOMAIN

CARD_FILENAME = "input-color-card.js"
CARD_PATH = Path(__file__).parent / "www" / CARD_FILENAME
CARD_URL = f"/{DOMAIN}/{CARD_FILENAME}"


@callback
def async_register_card(hass: HomeAssistant) -> None:
    """Register the card once the frontend is up, whichever loads first.

    The frontend is only an after_dependency, so headless setups work without
    it. That doesn't guarantee it is loaded before this integration.
    """
    async_when_setup(hass, "frontend", _async_register_card)


async def _async_register_card(hass: HomeAssistant, _component: str) -> None:
    """Expose the card at CARD_URL and add it to the frontend's module list.

    An extra module URL (rather than a Lovelace resource) works for YAML-mode
    dashboards too and leaves nothing behind in storage if the integration is
    removed. The version query busts browser caches on upgrade.
    """
    integration = await async_get_integration(hass, DOMAIN)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(CARD_URL, str(CARD_PATH), cache_headers=True)]
    )
    add_extra_js_url(hass, f"{CARD_URL}?v={integration.version}")
