"""Cache headers for the SPA shell and hashed assets.

A deploy replaces the hashed chunk names; a stale browser tab may still request
an old chunk and get a 404. That miss must not be cached as immutable, and the
SPA shell must always revalidate so the new index.html (with new chunk names)
is picked up.
"""

import asyncio

from httpx import ASGITransport, AsyncClient

from app.main import app


def _get(path: str):
    async def request():
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.get(path)

    return asyncio.run(request())


def test_missing_hashed_asset_is_not_cached_as_immutable():
    response = _get("/assets/DashboardPage-stale123456.js")

    assert response.status_code == 404
    assert response.headers["cache-control"] == "no-store"
    assert "immutable" not in response.headers["cache-control"]


def test_missing_uploaded_file_is_not_cached_as_immutable():
    response = _get("/static/uploads/missing-image.png")

    assert response.status_code == 404
    assert response.headers["cache-control"] == "no-store"
