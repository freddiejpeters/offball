"""Only use loopback. The Mac preview can coexist with a running demo."""
import os

OFFSET = 10 if os.getenv("OFFBALL_PREVIEW") == "1" else 0
APP_PORT = 8787 + OFFSET
TEMPORAL_PORT = 7326 + OFFSET
UI_PORT = 8326 + OFFSET
APP_URL = f"http://127.0.0.1:{APP_PORT}"
UI_URL = f"http://127.0.0.1:{UI_PORT}"
