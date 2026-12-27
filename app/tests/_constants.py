"""Shared test constants for Path Rakshak backend verification."""
from __future__ import annotations

FORBIDDEN_IMPORTS: frozenset[str] = frozenset(
    {"numpy", "pandas", "scipy", "osmnx", "geopandas", "shapely"}
)
