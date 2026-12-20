"""Compact PRCSR002 binary CSR encoder, decoder, and round-trip verifier for Path Rakshak.

Wire format (all multi-byte scalars little-endian):
    Header (<8sHHIIIIII, 36 bytes):
        magic    : 8s  = b"PRCSR002"
        version  : H   = 2
        flags    : H   = bitmask:
                         bit 0 (0x01): u16_idx    -> targets, rev_sources, rev_to_fwd_edge are uint16
                                                     (set when N <= 65535 and E <= 65535)
                         bit 1 (0x02): has_rev    -> reverse CSR arrays are included
                         bit 2 (0x04): u16_corr   -> corridor_idx is uint16 (when nC <= 65535)
                         bit 3 (0x08): u16_cap    -> capacities are uint16 (exact ints in 0..65535),
                                                     else float32
                         bit 4 (0x10): custom_lut -> 4 x float64 cut_threshold LUT follows header
        reserved : I   = 0 (natural 4-byte alignment for counts)
        N, E, nC, nR, nW : uint32

    Optional LUT (only when custom_lut flag is set):
        cut_lut  : float64[4] indexed by disruption_tier (0..3).
                   Default fixed LUT: (999.0, 10.3, 27.6, 44.8).

    Forward CSR arrays:
        offsets      : uint32[N + 1]
        targets      : uint16[E] if u16_idx else uint32[E]
        base_times   : float32[E]
        capacities   : uint16[E] if u16_cap else float32[E]
        packed_flags : uint16[E]
                         bit 0      : lit (1b)
                         bit 1      : step_free (1b)
                         bits 2..3  : disruption_tier (2b, 0..3)
                         bits 4..5  : static_caution (2b, 0..3)
                         bits 6..7  : feed_group (2b, 0..3; is_road == (feed_group == 0))
                         bit 8      : dynamic_gate (1b)
                         bits 9..15 : reserved (0)
        corridor_idx : uint16[E] if u16_corr else uint32[E]
        repair_sparse: count (uint32) followed by `count` pairs of (edge_idx: uint32, ridx: uint16)

    Reverse CSR arrays (only when has_rev flag is set):
        rev_offsets     : uint32[N + 1]
        rev_sources     : uint16[E] if u16_idx else uint32[E]
        rev_to_fwd_edge : uint16[E] if u16_idx else uint32[E]
"""

from __future__ import annotations

import argparse
from array import array
from pathlib import Path
import struct
import sys
from typing import Any, Dict, List, Optional, Tuple

PRCSR001_MAGIC = b"PRCSR001"
PRCSR001_HEADER_FMT = "<8sIIIIII"
PRCSR001_HEADER_SIZE = struct.calcsize(PRCSR001_HEADER_FMT)

PRCSR002_MAGIC = b"PRCSR002"
PRCSR002_VERSION = 2
PRCSR002_HEADER_FMT = "<8sHHIIIIII"
PRCSR002_HEADER_SIZE = struct.calcsize(PRCSR002_HEADER_FMT)

FLAG_U16_IDX = 1 << 0
FLAG_HAS_REV = 1 << 1
FLAG_U16_CORR = 1 << 2
FLAG_U16_CAP = 1 << 3
FLAG_CUSTOM_LUT = 1 << 4

DEFAULT_CUT_LUT: Tuple[float, float, float, float] = (999.0, 10.3, 27.6, 44.8)

REPAIR_PAIR_FMT = "<IH"
REPAIR_PAIR_SIZE = struct.calcsize(REPAIR_PAIR_FMT)


def _to_le_bytes(arr: array) -> bytes:
    """Serialize numeric array strictly in little-endian byte order."""
    out = array(arr.typecode, arr)
    if sys.byteorder != "little":
        out.byteswap()
    return out.tobytes()


def _read_array(buf: memoryview, off: int, typecode: str, count: int) -> Tuple[array, int]:
    """Read `count` little-endian scalars of `typecode` from `buf` at byte offset `off`."""
    arr = array(typecode)
    nbytes = arr.itemsize * count
    end = off + nbytes
    if end > len(buf):
        raise ValueError(f"Truncated CSR buffer: need {end} bytes, have {len(buf)}")
    arr.frombytes(buf[off:end])
    if sys.byteorder != "little":
        arr.byteswap()
    return arr, end


def _read_u8(buf: memoryview, off: int, count: int) -> Tuple[bytes, int]:
    end = off + count
    if end > len(buf):
        raise ValueError(f"Truncated CSR buffer: need {end} bytes, have {len(buf)}")
    return bytes(buf[off:end]), end


def decode_prcsr001(data: bytes) -> Dict[str, Any]:
    """Decode a PRCSR001 binary buffer into a plain dictionary."""
    if len(data) < PRCSR001_HEADER_SIZE:
        raise ValueError("Buffer too short for PRCSR001 header")
    magic, version, N, E, nC, nR, nW = struct.unpack_from(PRCSR001_HEADER_FMT, data, 0)
    if magic != PRCSR001_MAGIC or version != 1:
        raise ValueError(f"Invalid PRCSR001 header: magic={magic!r}, version={version}")

    mv = memoryview(data)
    off = PRCSR001_HEADER_SIZE
    offsets, off = _read_array(mv, off, "I", N + 1)
    targets, off = _read_array(mv, off, "I", E)
    base_times, off = _read_array(mv, off, "d", E)
    capacities, off = _read_array(mv, off, "d", E)
    cut_thresholds, off = _read_array(mv, off, "d", E)

    disruption_tiers, off = _read_u8(mv, off, E)
    static_cautions, off = _read_u8(mv, off, E)
    lit_flags, off = _read_u8(mv, off, E)
    step_free_flags, off = _read_u8(mv, off, E)
    is_road_flags, off = _read_u8(mv, off, E)
    feed_group, off = _read_u8(mv, off, E)
    dynamic_gate_mask, off = _read_u8(mv, off, E)

    corridor_idx, off = _read_array(mv, off, "I", E)
    repair_idx, off = _read_array(mv, off, "I", E)
    rev_offsets, off = _read_array(mv, off, "I", N + 1)
    rev_sources, off = _read_array(mv, off, "I", E)
    rev_to_fwd_edge, off = _read_array(mv, off, "I", E)

    if off != len(data):
        raise ValueError(f"Trailing bytes in PRCSR001: consumed {off}, total {len(data)}")

    return {
        "version": 1,
        "N": N,
        "E": E,
        "nC": nC,
        "nR": nR,
        "nW": nW,
        "offsets": offsets,
        "targets": targets,
        "base_times": base_times,
        "capacities": capacities,
        "cut_thresholds": cut_thresholds,
        "disruption_tiers": disruption_tiers,
        "static_cautions": static_cautions,
        "lit_flags": lit_flags,
        "step_free_flags": step_free_flags,
        "is_road_flags": is_road_flags,
        "feed_group": feed_group,
        "dynamic_gate_mask": dynamic_gate_mask,
        "corridor_idx": corridor_idx,
        "repair_idx": repair_idx,
        "rev_offsets": rev_offsets,
        "rev_sources": rev_sources,
        "rev_to_fwd_edge": rev_to_fwd_edge,
    }


def _derive_cut_lut(
    disruption_tiers: bytes,
    cut_thresholds: Any,
) -> Tuple[Tuple[float, float, float, float], bool]:
    """Derive tier -> cut_threshold LUT; return (lut, is_custom). Raises if non-functional."""
    lut = list(DEFAULT_CUT_LUT)
    seen: Dict[int, float] = {}
    for tier, cut in zip(disruption_tiers, cut_thresholds):
        if not (0 <= tier <= 3):
            raise ValueError(f"disruption_tier out of 2-bit range: {tier}")
        fcut = float(cut)
        if tier in seen:
            if seen[tier] != fcut:
                raise ValueError(
                    f"Non-deterministic cut_threshold for tier {tier}: {seen[tier]} vs {fcut}"
                )
        else:
            seen[tier] = fcut
            lut[tier] = fcut
    lut_tuple = (lut[0], lut[1], lut[2], lut[3])
    return lut_tuple, lut_tuple != DEFAULT_CUT_LUT


def _pack_edge_flags(
    E: int,
    lit_flags: bytes,
    step_free_flags: bytes,
    disruption_tiers: bytes,
    static_cautions: bytes,
    feed_group: bytes,
    dynamic_gate_mask: bytes,
    is_road_flags: Optional[bytes] = None,
) -> array:
    packed = array("H", [0]) * E
    for i in range(E):
        lit = lit_flags[i]
        step = step_free_flags[i]
        tier = disruption_tiers[i]
        caution = static_cautions[i]
        fgroup = feed_group[i]
        gate = dynamic_gate_mask[i]
        if lit not in (0, 1) or step not in (0, 1) or gate not in (0, 1):
            raise ValueError(f"Boolean flag out of range at edge {i}: lit={lit} step={step} gate={gate}")
        if not (0 <= tier <= 3 and 0 <= caution <= 3 and 0 <= fgroup <= 3):
            raise ValueError(
                f"2-bit field out of range at edge {i}: tier={tier} caution={caution} feed_group={fgroup}"
            )
        if is_road_flags is not None and bool(is_road_flags[i]) != (fgroup == 0):
            raise ValueError(
                f"is_road_flags mismatch vs feed_group==0 at edge {i}: is_road={is_road_flags[i]} feed={fgroup}"
            )
        packed[i] = (
            lit
            | (step << 1)
            | (tier << 2)
            | (caution << 4)
            | (fgroup << 6)
            | (gate << 8)
        )
    return packed


def encode_prcsr002(csr: Dict[str, Any], include_rev: bool = True) -> bytes:
    """Encode a CSR dict (e.g. from decode_prcsr001) into compact PRCSR002 bytes."""
    N = int(csr["N"])
    E = int(csr["E"])
    nC = int(csr["nC"])
    nR = int(csr["nR"])
    nW = int(csr["nW"])

    if nR > 65535:
        raise ValueError(f"nR={nR} exceeds uint16 sparse repair index capacity")

    u16_idx = N <= 65535 and E <= 65535
    u16_corr = nC <= 65535
    caps_src = csr["capacities"]
    u16_cap = all(float(c).is_integer() and 0.0 <= float(c) <= 65535.0 for c in caps_src)

    lut, is_custom_lut = _derive_cut_lut(csr["disruption_tiers"], csr["cut_thresholds"])

    flags = 0
    if u16_idx:
        flags |= FLAG_U16_IDX
    if include_rev:
        flags |= FLAG_HAS_REV
    if u16_corr:
        flags |= FLAG_U16_CORR
    if u16_cap:
        flags |= FLAG_U16_CAP
    if is_custom_lut:
        flags |= FLAG_CUSTOM_LUT

    idx_tc = "H" if u16_idx else "I"
    corr_tc = "H" if u16_corr else "I"

    offsets = array("I", (int(x) for x in csr["offsets"]))
    targets = array(idx_tc, (int(x) for x in csr["targets"]))
    base_times = array("f", (float(x) for x in csr["base_times"]))
    capacities = (
        array("H", (int(c) for c in caps_src))
        if u16_cap
        else array("f", (float(c) for c in caps_src))
    )
    packed_flags = _pack_edge_flags(
        E,
        csr["lit_flags"],
        csr["step_free_flags"],
        csr["disruption_tiers"],
        csr["static_cautions"],
        csr["feed_group"],
        csr["dynamic_gate_mask"],
        is_road_flags=csr.get("is_road_flags"),
    )
    corridor_idx = array(corr_tc, (int(x) for x in csr["corridor_idx"]))

    repair_pairs: List[Tuple[int, int]] = []
    for edge_idx, ridx in enumerate(csr["repair_idx"]):
        ir = int(ridx)
        if ir != 0:
            if not (0 <= ir <= 65535):
                raise ValueError(f"repair_idx out of uint16 range at edge {edge_idx}: {ir}")
            repair_pairs.append((edge_idx, ir))

    chunks: List[bytes] = [
        struct.pack(PRCSR002_HEADER_FMT, PRCSR002_MAGIC, PRCSR002_VERSION, flags, 0, N, E, nC, nR, nW)
    ]
    if is_custom_lut:
        chunks.append(struct.pack("<4d", *lut))

    chunks.extend(
        (
            _to_le_bytes(offsets),
            _to_le_bytes(targets),
            _to_le_bytes(base_times),
            _to_le_bytes(capacities),
            _to_le_bytes(packed_flags),
            _to_le_bytes(corridor_idx),
            struct.pack("<I", len(repair_pairs)),
        )
    )
    if repair_pairs:
        buf = bytearray(len(repair_pairs) * REPAIR_PAIR_SIZE)
        for k, (edge_idx, ir) in enumerate(repair_pairs):
            struct.pack_into(REPAIR_PAIR_FMT, buf, k * REPAIR_PAIR_SIZE, edge_idx, ir)
        chunks.append(bytes(buf))

    if include_rev:
        rev_offsets = array("I", (int(x) for x in csr["rev_offsets"]))
        rev_sources = array(idx_tc, (int(x) for x in csr["rev_sources"]))
        rev_to_fwd_edge = array(idx_tc, (int(x) for x in csr["rev_to_fwd_edge"]))
        chunks.extend(
            (
                _to_le_bytes(rev_offsets),
                _to_le_bytes(rev_sources),
                _to_le_bytes(rev_to_fwd_edge),
            )
        )

    return b"".join(chunks)


def decode_prcsr002(data: bytes) -> Dict[str, Any]:
    """Decode a PRCSR002 binary buffer back into the standard CSR dictionary layout."""
    if len(data) < PRCSR002_HEADER_SIZE:
        raise ValueError("Buffer too short for PRCSR002 header")
    magic, version, flags, reserved, N, E, nC, nR, nW = struct.unpack_from(
        PRCSR002_HEADER_FMT, data, 0
    )
    if magic != PRCSR002_MAGIC or version != PRCSR002_VERSION:
        raise ValueError(f"Invalid PRCSR002 header: magic={magic!r}, version={version}")
    if reserved != 0:
        raise ValueError(f"Unexpected non-zero reserved header field: {reserved}")

    u16_idx = bool(flags & FLAG_U16_IDX)
    has_rev = bool(flags & FLAG_HAS_REV)
    u16_corr = bool(flags & FLAG_U16_CORR)
    u16_cap = bool(flags & FLAG_U16_CAP)
    custom_lut = bool(flags & FLAG_CUSTOM_LUT)

    idx_tc = "H" if u16_idx else "I"
    corr_tc = "H" if u16_corr else "I"
    cap_tc = "H" if u16_cap else "f"

    mv = memoryview(data)
    off = PRCSR002_HEADER_SIZE
    if custom_lut:
        if off + 32 > len(data):
            raise ValueError("Truncated PRCSR002 custom cut LUT")
        cut_lut = struct.unpack_from("<4d", data, off)
        off += 32
    else:
        cut_lut = DEFAULT_CUT_LUT

    offsets, off = _read_array(mv, off, "I", N + 1)
    targets, off = _read_array(mv, off, idx_tc, E)
    base_times, off = _read_array(mv, off, "f", E)
    capacities, off = _read_array(mv, off, cap_tc, E)
    packed_flags, off = _read_array(mv, off, "H", E)
    corridor_idx, off = _read_array(mv, off, corr_tc, E)

    if off + 4 > len(data):
        raise ValueError("Truncated PRCSR002 sparse repair count")
    (repair_count,) = struct.unpack_from("<I", data, off)
    off += 4
    repair_end = off + repair_count * REPAIR_PAIR_SIZE
    if repair_end > len(data):
        raise ValueError("Truncated PRCSR002 sparse repair pairs")
    repair_idx = array("I", [0]) * E
    for k in range(repair_count):
        edge_idx, ridx = struct.unpack_from(REPAIR_PAIR_FMT, data, off + k * REPAIR_PAIR_SIZE)
        repair_idx[edge_idx] = ridx
    off = repair_end

    rev_offsets = None
    rev_sources = None
    rev_to_fwd_edge = None
    if has_rev:
        rev_offsets, off = _read_array(mv, off, "I", N + 1)
        rev_sources, off = _read_array(mv, off, idx_tc, E)
        rev_to_fwd_edge, off = _read_array(mv, off, idx_tc, E)

    if off != len(data):
        raise ValueError(f"Trailing bytes in PRCSR002: consumed {off}, total {len(data)}")

    lit_flags = bytearray(E)
    step_free_flags = bytearray(E)
    disruption_tiers = bytearray(E)
    static_cautions = bytearray(E)
    feed_group = bytearray(E)
    is_road_flags = bytearray(E)
    dynamic_gate_mask = bytearray(E)
    cut_thresholds = array("d", [0.0]) * E

    for i, pf in enumerate(packed_flags):
        lit_flags[i] = pf & 0x1
        step_free_flags[i] = (pf >> 1) & 0x1
        tier = (pf >> 2) & 0x3
        disruption_tiers[i] = tier
        cut_thresholds[i] = cut_lut[tier]
        static_cautions[i] = (pf >> 4) & 0x3
        fg = (pf >> 6) & 0x3
        feed_group[i] = fg
        is_road_flags[i] = 1 if fg == 0 else 0
        dynamic_gate_mask[i] = (pf >> 8) & 0x1

    out: Dict[str, Any] = {
        "version": PRCSR002_VERSION,
        "flags": flags,
        "N": N,
        "E": E,
        "nC": nC,
        "nR": nR,
        "nW": nW,
        "offsets": offsets,
        "targets": targets,
        "base_times": array("d", (float(x) for x in base_times)),
        "capacities": array("d", (float(x) for x in capacities)),
        "cut_thresholds": cut_thresholds,
        "disruption_tiers": bytes(disruption_tiers),
        "static_cautions": bytes(static_cautions),
        "lit_flags": bytes(lit_flags),
        "step_free_flags": bytes(step_free_flags),
        "is_road_flags": bytes(is_road_flags),
        "feed_group": bytes(feed_group),
        "dynamic_gate_mask": bytes(dynamic_gate_mask),
        "corridor_idx": corridor_idx,
        "repair_idx": repair_idx,
    }
    if has_rev:
        out["rev_offsets"] = rev_offsets
        out["rev_sources"] = rev_sources
        out["rev_to_fwd_edge"] = rev_to_fwd_edge
    return out


def verify_roundtrip(csr_path: Path, out_path: Optional[Path] = None) -> Dict[str, Any]:
    """Round-trip PRCSR001 -> PRCSR002 -> dict and assert zero integer/flag loss."""
    raw_v1 = csr_path.read_bytes()
    v1 = decode_prcsr001(raw_v1)
    raw_v2 = encode_prcsr002(v1, include_rev=True)
    v2 = decode_prcsr002(raw_v2)

    for key in ("N", "E", "nC", "nR", "nW"):
        assert v1[key] == v2[key], f"Mismatch on header field {key}: {v1[key]} vs {v2[key]}"

    int_and_flag_keys = (
        "offsets",
        "targets",
        "disruption_tiers",
        "static_cautions",
        "lit_flags",
        "step_free_flags",
        "is_road_flags",
        "feed_group",
        "dynamic_gate_mask",
        "corridor_idx",
        "repair_idx",
        "rev_offsets",
        "rev_sources",
        "rev_to_fwd_edge",
    )
    for key in int_and_flag_keys:
        assert list(v1[key]) == list(v2[key]), f"Lossy round-trip on {key}"

    assert list(v1["capacities"]) == list(v2["capacities"]), "Lossy round-trip on capacities"
    assert list(v1["cut_thresholds"]) == list(v2["cut_thresholds"]), "Lossy round-trip on cut_thresholds"

    max_bt_err = max(abs(a - b) for a, b in zip(v1["base_times"], v2["base_times"])) if v1["E"] else 0.0
    assert max_bt_err < 1e-5, f"base_times float32 error too large: {max_bt_err}"

    if out_path is not None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(raw_v2)

    E = max(v1["E"], 1)
    savings_bytes = len(raw_v1) - len(raw_v2)
    savings_pct = (savings_bytes / len(raw_v1)) * 100.0
    return {
        "file": str(csr_path),
        "N": v1["N"],
        "E": v1["E"],
        "nC": v1["nC"],
        "nR": v1["nR"],
        "nW": v1["nW"],
        "v1_bytes": len(raw_v1),
        "v2_bytes": len(raw_v2),
        "v1_bytes_per_edge": len(raw_v1) / E,
        "v2_bytes_per_edge": len(raw_v2) / E,
        "savings_bytes": savings_bytes,
        "savings_pct": savings_pct,
        "flags": v2["flags"],
        "max_base_time_err": max_bt_err,
        "nonzero_repairs": sum(1 for r in v1["repair_idx"] if r != 0),
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Path Rakshak PRCSR002 compact CSR codec & verifier.")
    parser.add_argument("--verify", required=True, type=Path, help="Path to existing PRCSR001 city_csr.bin")
    parser.add_argument("--out", type=Path, default=None, help="Optional output path for encoded PRCSR002 file")
    args = parser.parse_args(argv)

    stats = verify_roundtrip(args.verify, out_path=args.out)
    print(f"PASS PRCSR001 -> PRCSR002 -> dict round-trip: {stats['file']}")
    print(
        f"  Graph: N={stats['N']} E={stats['E']} nC={stats['nC']} nR={stats['nR']} nW={stats['nW']} "
        f"(nonzero repairs={stats['nonzero_repairs']})"
    )
    print(
        f"  PRCSR001: {stats['v1_bytes']:,} bytes ({stats['v1_bytes_per_edge']:.2f} B/edge)"
    )
    print(
        f"  PRCSR002: {stats['v2_bytes']:,} bytes ({stats['v2_bytes_per_edge']:.2f} B/edge)  flags=0x{stats['flags']:02x}"
    )
    print(
        f"  Savings : {stats['savings_bytes']:,} bytes ({stats['savings_pct']:.2f}%)"
    )
    print(
        f"  Max base_times abs err: {stats['max_base_time_err']:.3e} (limit < 1e-5)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
