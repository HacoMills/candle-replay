"""Refresh the public market directory, historical archives, and offline JS chunks."""
from download import api, get, here, main as fetch_archives
from pack import main as build


if __name__ == "__main__":
    directory = get(api + "exchangeInfo?permissions=SPOT&showPermissionSets=false")
    (here / "exchange.json").write_bytes(directory)
    fetch_archives()
    build()

