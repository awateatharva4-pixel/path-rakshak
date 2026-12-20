import os
import pymupdf
from pptx import Presentation
from pptx.util import Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

TEMPLATE = r"e:\atharva\INCURSION_2027\Incursion2027_Idea_Submission_Template_Final.pptx"
OUT_PPTX = r"e:\atharva\INCURSION_2027\Path_Rakshak_SC1_Incursion2027.pptx"
OUT_PDF = r"e:\atharva\INCURSION_2027\Path_Rakshak_SC1_Incursion2027.pdf"
PREVIEW_DIR = r"C:\Users\HP\.gemini\antigravity\brain\e8bba2e7-ea69-4509-9685-c86681338f28\scratch\slide_previews"

NAVY = RGBColor(0x12, 0x17, 0x2B)
SLATE = RGBColor(0x5B, 0x62, 0x75)
BODY = RGBColor(0x2D, 0x37, 0x48)
SOFT_BG = RGBColor(0xF4, 0xF5, 0xF8)
BORDER = RGBColor(0xD8, 0xDE, 0xE9)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
GREEN = RGBColor(0x1F, 0x8A, 0x3F)
GREEN_BG = RGBColor(0xEE, 0xFA, 0xF1)
GOLD = RGBColor(0xC9, 0xA2, 0x27)
GOLD_BG = RGBColor(0xFE, 0xF9, 0xE7)
CYAN = RGBColor(0x1E, 0x9F, 0xBF)
CYAN_BG = RGBColor(0xEC, 0xF8, 0xFB)
RED = RGBColor(0xD9, 0x40, 0x2B)
RED_BG = RGBColor(0xFE, 0xEF, 0xED)
BLUE_TINT = RGBColor(0xEE, 0xF4, 0xFC)
DARK_CANVAS = RGBColor(0x0F, 0x17, 0x2A)
DARK_CARD = RGBColor(0x1E, 0x29, 0x3B)
NEON_CYAN = RGBColor(0x38, 0xBD, 0xF8)
NEON_GREEN = RGBColor(0x34, 0xD3, 0x99)
NEON_RED = RGBColor(0xF8, 0x71, 0x71)
NEON_AMBER = RGBColor(0xFB, 0xBF, 0x24)
MUTED_LIGHT = RGBColor(0x94, 0xA3, 0xB8)


def add_rect(slide, x, y, w, h, fill=None, line=None, line_pt=0.75, rounded=False):
    st = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    sh = slide.shapes.add_shape(st, Pt(x), Pt(y), Pt(w), Pt(h))
    if rounded and len(sh.adjustments) > 0:
        sh.adjustments[0] = 0.06
    if fill is not None:
        sh.fill.solid()
        sh.fill.fore_color.rgb = fill
    else:
        sh.fill.background()
    if line is not None:
        sh.line.color.rgb = line
        sh.line.width = Pt(line_pt)
    else:
        sh.line.fill.background()
    return sh


def add_tb(slide, x, y, w, h, runs, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP,
           margins=(4, 4, 2, 2), line_spacing=1.12, fill=None, line=None, rounded=False):
    if fill is not None or line is not None:
        tb = add_rect(slide, x, y, w, h, fill=fill, line=line, rounded=rounded)
    else:
        tb = slide.shapes.add_textbox(Pt(x), Pt(y), Pt(w), Pt(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = Pt(margins[0])
    tf.margin_right = Pt(margins[1])
    tf.margin_top = Pt(margins[2])
    tf.margin_bottom = Pt(margins[3])
    # runs is a list of paragraphs; each paragraph is list of (text, size, bold, color, font_name)
    for p_idx, para_runs in enumerate(runs):
        p = tf.paragraphs[0] if p_idx == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        p.space_before = Pt(0)
        p.space_after = Pt(2)
        for text, sz, bold, col, fname in para_runs:
            r = p.add_run()
            r.text = text
            r.font.size = Pt(sz)
            r.font.bold = bold
            r.font.color.rgb = col
            r.font.name = fname
    return tb


def set_box_text(shape, paragraphs, anchor=MSO_ANCHOR.TOP):
    tf = shape.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = Pt(0)
    tf.margin_right = Pt(0)
    tf.margin_top = Pt(0)
    tf.margin_bottom = Pt(0)
    for i in range(len(tf.paragraphs) - 1, 0, -1):
        p_el = tf.paragraphs[i]._p
        p_el.getparent().remove(p_el)
    for p_idx, (align, para_runs) in enumerate(paragraphs):
        p = tf.paragraphs[0] if p_idx == 0 else tf.add_paragraph()
        p.clear()
        p.alignment = align
        p.space_before = Pt(0)
        p.space_after = Pt(1.5)
        for text, sz, bold, col in para_runs:
            r = p.add_run()
            r.text = text
            r.font.name = "Calibri"
            r.font.size = Pt(sz)
            r.font.bold = bold
            r.font.color.rgb = col


def build_slide1(slide):
    shapes = {sh.name: sh for sh in slide.shapes}
    set_box_text(shapes["Text 3"], [
        (PP_ALIGN.CENTER, [("Path Rakshak", 22, True, NAVY)])
    ], anchor=MSO_ANCHOR.MIDDLE)
    set_box_text(shapes["Text 4"], [
        (PP_ALIGN.CENTER, [("INCURSION 2027  ·  Survival City SC-1", 13, False, SLATE)])
    ], anchor=MSO_ANCHOR.MIDDLE)

    # Expand right-column placeholder frames cleanly into 40 pt inside 43.2 pt rows
    for nm in ["Text 6", "Text 8", "Text 10", "Text 12"]:
        shapes[nm].height = Pt(40.0)

    set_box_text(shapes["Text 6"], [
        (PP_ALIGN.LEFT, [("Team Shadow — Path Rakshak", 11.0, True, NAVY)]),
        (PP_ALIGN.LEFT, [("Atharva Awate  ·  Venkatesh Pai", 8.2, False, SLATE)]),
        (PP_ALIGN.LEFT, [("Maahi Kabra  ·  Tanishka Jadhav", 8.2, False, SLATE)]),
    ])
    set_box_text(shapes["Text 8"], [
        (PP_ALIGN.LEFT, [("TRACK 05: Survival City  ·  SC-1", 11.5, True, GREEN)]),
    ], anchor=MSO_ANCHOR.MIDDLE)
    set_box_text(shapes["Text 10"], [
        (PP_ALIGN.LEFT, [("Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures", 8.7, True, NAVY)]),
    ])
    set_box_text(shapes["Text 12"], [
        (PP_ALIGN.LEFT, [("KIT's College of Engineering, Kolhapur, MH", 10.5, True, NAVY)]),
    ], anchor=MSO_ANCHOR.MIDDLE)


def build_slide2(slide):
    cards = [
        {
            "accent": RED, "bg": RED_BG, "tag": "01 // NETWORK ISOLATION",
            "kpi": "8,000+ AREAS", "sub": "", "title": "Chokepoint Cascade Cuts",
            "body": "Floods sever bridges, transit; isolating wards from hospitals, schools, markets (Boeing & Ha, 2024).",
            "pill": "Maps Show Traffic, Not Recovery",
        },
        {
            "accent": GOLD, "bg": GOLD_BG, "tag": "02 // SAFETY & ACCESS",
            "kpi": "NO SAFE-LIT MODE", "sub": "", "title": "Blind Night & Step Detours",
            "body": "Transit cuts detour women and accessible riders onto dark alleys, stairs (Shah et al., 2017).",
            "pill": "Zero Lit or Step-Free Recovery",
        },
        {
            "accent": CYAN, "bg": CYAN_BG, "tag": "03 // EMS & CROWDING",
            "kpi": "23.15m / 39.41m", "sub": "arr / trans · MEMS 108 EMS", "title": "EMS Delays & ER Access Loss",
            "body": "MEMS 108 exceeds ≤20m (Jana 2023); Pune loses 5.14% 15m ER access (Priyadarshan & Mishra, 2026).",
            "pill": "Pune 5.14% ER Penalty · Crowding",
        },
    ]
    xs = [36, 258, 480]
    for x, c in zip(xs, cards):
        add_rect(slide, x, 96, 204, 216, fill=WHITE, line=BORDER, line_pt=0.8)
        add_rect(slide, x, 96, 204, 4, fill=c["accent"])
        add_tb(slide, x + 10, 108, 184, 18, [[(c["tag"], 8.5, True, c["accent"], "Calibri")]],
               margins=(6, 6, 2, 2), fill=c["bg"], anchor=MSO_ANCHOR.MIDDLE)
        kpi_runs = [[(c["kpi"], 17.5 if len(c["kpi"]) > 13 else 19, True, c["accent"], "Calibri")]]
        if c["sub"]:
            kpi_runs.append([(c["sub"], 7.8, True, SLATE, "Calibri")])
        add_tb(slide, x + 10, 131, 184, 38, kpi_runs, margins=(2, 2, 0, 0), line_spacing=1.05)
        add_tb(slide, x + 10, 173, 184, 24, [[(c["title"], 12.0, True, NAVY, "Calibri")]], margins=(2, 2, 0, 0))
        add_tb(slide, x + 10, 198, 184, 70, [[(c["body"], 9.5, False, BODY, "Calibri")]],
               margins=(2, 2, 0, 0), line_spacing=1.18)
        add_tb(slide, x + 10, 278, 184, 24, [[(c["pill"], 8.2, True, c["accent"], "Calibri")]],
               align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margins=(4, 4, 2, 2),
               fill=c["bg"], line=c["accent"], rounded=True)

    add_rect(slide, 36, 324, 648, 34, fill=BLUE_TINT, line=BORDER, line_pt=0.75)
    add_rect(slide, 36, 324, 4, 34, fill=NAVY)
    add_tb(slide, 46, 324, 634, 34, [
        [("Ground Reality: ", 9.5, True, NAVY, "Calibri"),
         ("Monsoon floods in Pune & Maharashtra sever key bridges, crowd detours, and stall ambulances.", 9.5, False, NAVY, "Calibri")]
    ], anchor=MSO_ANCHOR.MIDDLE, margins=(4, 4, 2, 2))


def build_slide3(slide):
    xs = [36, 258, 480]
    # Arrows between panels
    for ax in [242, 464]:
        add_tb(slide, ax, 192, 14, 22, [[("→", 16, True, CYAN, "Calibri")]],
               align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))

    # Panel 1
    x = xs[0]
    add_rect(slide, x, 96, 204, 216, fill=WHITE, line=BORDER, line_pt=0.8)
    add_tb(slide, x, 96, 204, 26, [[("1. INGEST & STRESS", 10.5, True, WHITE, "Calibri")]],
           fill=NAVY, anchor=MSO_ANCHOR.MIDDLE, margins=(10, 6, 2, 2))
    add_tb(slide, x + 8, 128, 188, 92, [
        [("• Organizer OSM (lit, steps) + GTFS/route=bus + Hospitals, Schools & Markets", 8.8, False, BODY, "Calibri")],
        [("• Failure Slider (10%–50%) & organizer/synthetic failure sets", 8.8, False, BODY, "Calibri")],
        [("• Optional SC-1 5-confirm fault guard (1=Logged, 2–4=Caution)", 8.8, False, BODY, "Calibri")],
    ], margins=(2, 2, 0, 0), line_spacing=1.12)
    # Compact schematic box
    add_rect(slide, x + 10, 225, 184, 78, fill=DARK_CANVAS, line=NAVY, rounded=True)
    add_tb(slide, x + 16, 230, 172, 16, [[("OSM + GTFS CORRIDOR SNAPSHOT", 7.2, True, MUTED_LIGHT, "Consolas")]], margins=(0, 0, 0, 0))
    add_rect(slide, x + 22, 255, 65, 3, fill=NEON_CYAN)
    add_rect(slide, x + 87, 255, 42, 3, fill=NEON_RED)
    add_rect(slide, x + 129, 255, 50, 3, fill=NEON_AMBER)
    add_tb(slide, x + 16, 265, 172, 32, [
        [("✕ Bridge Cut   ▲ Crowding   ● 5/5 Gate", 7.5, True, WHITE, "Consolas")],
        [("   Routes W3/W5 -> Hospital / School / Mkt", 7.0, False, NEON_CYAN, "Calibri")],
    ], margins=(0, 0, 0, 0), line_spacing=1.15)

    # Panel 2 (Highlight)
    x = xs[1]
    add_rect(slide, x, 96, 204, 216, fill=CYAN_BG, line=CYAN, line_pt=1.5)
    add_tb(slide, x, 96, 204, 26, [[("2. MULTIMODAL SOLVER", 10.5, True, WHITE, "Calibri")]],
           fill=CYAN, anchor=MSO_ANCHOR.MIDDLE, margins=(10, 6, 2, 2))
    add_tb(slide, x + 10, 130, 184, 125, [
        [("✓ ", 9.5, True, CYAN, "Calibri"), ("Road + GTFS: ", 9.0, True, NAVY, "Calibri"),
         ("Transfer = Board + Headway/2 + Crowd", 9.0, False, BODY, "Calibri")],
        [("✓ ", 9.5, True, CYAN, "Calibri"), ("4 Policy Modes: ", 9.0, True, NAVY, "Calibri"),
         ("Fastest · Safe-Lit · Step-Free · Combined", 9.0, False, BODY, "Calibri")],
        [("✓ ", 9.5, True, CYAN, "Calibri"), ("MSA Load Balance: ", 9.0, True, NAVY, "Calibri"),
         ("deters saturated bottleneck detours", 9.0, False, BODY, "Calibri")],
    ], margins=(2, 2, 0, 0), line_spacing=1.25)
    add_tb(slide, x + 10, 268, 184, 34, [
        [("<1 ms Pilot OD", 8.5, True, WHITE, "Consolas")],
        [("<250 ms 50k CSR Target", 8.0, True, NEON_CYAN, "Consolas")],
    ], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, fill=NAVY, rounded=True, margins=(4, 4, 2, 2))

    # Panel 3
    x = xs[2]
    add_rect(slide, x, 96, 204, 216, fill=WHITE, line=BORDER, line_pt=0.8)
    add_tb(slide, x, 96, 204, 26, [[("3. SIMULATED ACTION & ROI", 10.5, True, WHITE, "Calibri")]],
           fill=GREEN, anchor=MSO_ANCHOR.MIDDLE, margins=(10, 6, 2, 2))
    add_tb(slide, x + 10, 130, 184, 130, [
        [("Outputs 4 SC-1 deltas + Top-3 Bridge & Link ROI:", 8.8, True, NAVY, "Calibri")],
        [("✓ ", 9.2, True, GREEN, "Calibri"), ("SIMULATED Police #A9F2 ", 9.0, True, NAVY, "Calibri"),
         ("(dark-corridor ping)", 8.8, False, BODY, "Calibri")],
        [("✓ ", 9.2, True, GREEN, "Calibri"), ("SIMULATED ER Pre-Alert ", 9.0, True, NAVY, "Calibri"),
         ("(surviving hospital ETA)", 8.8, False, BODY, "Calibri")],
        [("✓ ", 9.2, True, GREEN, "Calibri"), ("SIMULATED Planning Queue ", 9.0, True, NAVY, "Calibri"),
         ("(ranked repairs)", 8.8, False, BODY, "Calibri")],
    ], margins=(2, 2, 0, 0), line_spacing=1.22)
    add_tb(slide, x + 10, 274, 184, 28, [[("SIMULATED #A9F2 · TOP-3 ROI", 7.8, True, GREEN, "Consolas")]],
           align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, fill=GREEN_BG, line=GREEN, rounded=True, margins=(4, 4, 2, 2))

    # Bottom Invariant Strip
    add_rect(slide, 36, 324, 648, 34, fill=BLUE_TINT, line=BORDER, line_pt=0.75)
    add_rect(slide, 36, 324, 4, 34, fill=NAVY)
    add_tb(slide, 46, 324, 634, 34, [
        [("Invariant: ", 9.2, True, NAVY, "Calibri"),
         ("Prioritizes multimodal access & load balance; optional 5-confirm fault guard stores 0 persistent IDs.", 9.2, False, NAVY, "Calibri")]
    ], anchor=MSO_ANCHOR.MIDDLE, margins=(4, 4, 2, 2))


def build_slide4(slide):
    stages = [
        {
            "num": "STAGE 01", "title": "Graph Builder", "col": NAVY, "bg": SOFT_BG,
            "bullets": ["OSM + GTFS + route=bus fallback", "Hospitals, Schools & Markets POIs", "Organizer + 10%–50% failure sweeps"],
            "out": "OUT: BAKED_CSR_SQLITE",
        },
        {
            "num": "STAGE 02", "title": "Disruption & Crowding", "col": GOLD, "bg": GOLD_BG,
            "bullets": ["Cut-bridge cascade sim", "MSA crowding spillover", "Organizer + 5-confirm fault set"],
            "out": "OUT: DISRUPTION_&_LOAD",
        },
        {
            "num": "STAGE 03", "title": "Resilience Solver", "col": RED, "bg": RED_BG,
            "bullets": ["Cost = Time+Crowd+Dark/Step (4 modes)", "Transfer = Board + Headway/2 + Crowd", "Pruned Top-3 Bridge & Link ROI"],
            "out": "OUT: RECOVERY_&_ROI",
        },
        {
            "num": "STAGE 04", "title": "Unified 1-Canvas UI", "col": GREEN, "bg": GREEN_BG,
            "bullets": ["Pure-Python array CSR (<25 MB RSS)", "FastAPI REST (/simulate)", "MapLibre GL JS + 3 SIMULATED"],
            "out": "OUT: SIMULATED_SC1_APP",
        },
    ]
    xs = [36, 201.5, 367, 532.5]
    for idx, (x, st) in enumerate(zip(xs, stages)):
        if idx > 0:
            add_tb(slide, x - 13.5, 192, 13.5, 22, [[("→", 14, True, CYAN, "Calibri")]],
                   align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margins=(0, 0, 0, 0))
        add_rect(slide, x, 96, 151.5, 216, fill=WHITE if idx < 3 else GREEN_BG, line=BORDER, line_pt=0.8)
        add_rect(slide, x, 96, 151.5, 4, fill=st["col"])
        add_tb(slide, x + 8, 105, 135.5, 36, [
            [(st["num"], 8.0, True, st["col"], "Consolas")],
            [(st["title"], 11.0, True, NAVY, "Calibri")],
        ], margins=(2, 2, 0, 0), line_spacing=1.08)
        add_tb(slide, x + 8, 146, 135.5, 120, [
            [("• " + b, 8.6, False, BODY, "Calibri")] for b in st["bullets"]
        ], margins=(2, 2, 0, 0), line_spacing=1.22)
        add_tb(slide, x + 8, 276, 135.5, 26, [[(st["out"], 7.2, True, st["col"], "Consolas")]],
               align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, fill=st["bg"], line=st["col"], rounded=True, margins=(2, 2, 2, 2))

    add_rect(slide, 36, 324, 648, 34, fill=BLUE_TINT, line=BORDER, line_pt=0.75)
    add_rect(slide, 36, 324, 4, 34, fill=NAVY)
    add_tb(slide, 46, 324, 634, 34, [
        [("Stack: ", 9.0, True, NAVY, "Calibri"),
         ("Python · FastAPI · OSMnx (bake) · Pure-Python CSR · SQLite · React · TypeScript · MapLibre GL JS", 9.0, False, NAVY, "Calibri")]
    ], anchor=MSO_ANCHOR.MIDDLE, margins=(4, 4, 2, 2))


def build_slide5(slide):
    # Left-Top Red Card
    add_rect(slide, 36, 96, 266, 102, fill=WHITE, line=BORDER, line_pt=0.8)
    add_rect(slide, 36, 96, 266, 4, fill=RED)
    add_tb(slide, 44, 104, 250, 18, [[("WHY STANDARD MAPS FAIL", 9.5, True, RED, "Calibri")]],
           fill=RED_BG, anchor=MSO_ANCHOR.MIDDLE, margins=(6, 4, 1, 1))
    add_tb(slide, 44, 126, 250, 68, [
        [("• Ignores transit transfers & displaced crowding spillover.", 8.8, False, BODY, "Calibri")],
        [("• Detours women & step-free riders onto dark stairs.", 8.8, False, BODY, "Calibri")],
        [("• Never ranks Top-3 bridges or links for repair.", 8.8, False, BODY, "Calibri")],
    ], margins=(2, 2, 0, 0), line_spacing=1.2)

    # Left-Bottom Green Card
    add_rect(slide, 36, 206, 266, 152, fill=GREEN_BG, line=GREEN, line_pt=1.0)
    add_rect(slide, 36, 206, 266, 4, fill=GREEN)
    add_tb(slide, 44, 214, 250, 18, [[("PATH RAKSHAK 4-LAYER EDGE", 9.5, True, GREEN, "Calibri")]],
           margins=(4, 4, 1, 1))
    add_tb(slide, 44, 235, 250, 118, [
        [("01 ", 8.8, True, GREEN, "Consolas"), ("Multimodal+MSA: ", 8.8, True, NAVY, "Calibri"),
         ("Road + GTFS + transfers smooth load.", 8.6, False, BODY, "Calibri")],
        [("02 ", 8.8, True, GREEN, "Consolas"), ("Women's Safe-Lit: ", 8.8, True, NAVY, "Calibri"),
         ("Penalizes dark gaps; SIMULATED #A9F2 ping.", 8.6, False, BODY, "Calibri")],
        [("03 ", 8.8, True, GREEN, "Consolas"), ("Step-Free Access: ", 8.8, True, NAVY, "Calibri"),
         ("Blocks stairs (∞); Combined enforces both.", 8.6, False, BODY, "Calibri")],
        [("04 ", 8.8, True, GREEN, "Consolas"), ("Top-3 ROI + Guard: ", 8.8, True, NAVY, "Calibri"),
         ("Pruned ΔAccess repairs + 5-confirm guard.", 8.6, False, BODY, "Calibri")],
    ], margins=(4, 4, 0, 0), line_spacing=1.18)

    # Right Minimalist White MapLibre-style SC-1 Console Mockup
    slide.shapes.add_picture(
        r"e:\atharva\INCURSION_2027\slide5_map_ui.png",
        Pt(314),
        Pt(96),
        width=Pt(370),
        height=Pt(262),
    )


def build_slide6(slide):
    cols = [
        {
            "accent": NAVY, "title": "BUILDABILITY",
            "items": [
                ("Offline Bake: ", "Pre-bakes OSM, GTFS, POIs & failures into array CSR/SQLite."),
                ("Free-Tier RAM: ", "pilot_sim.py runs under 25 MB RSS (<<512 MB Render)."),
                ("City Latency: ", "<1 ms Pilot OD; <250 ms single-OD 50k CSR target."),
            ],
        },
        {
            "accent": CYAN, "title": "PRIVACY & SANDBOX",
            "items": [
                ("Zero PII: ", "Rotating session nonces only; zero persistent user IDs."),
                ("Organizer/Synthetic: ", "Official OSM/GTFS/POIs + synthetic fault sets only."),
                ("Sandbox Only: ", "Police, ER & Planning are strictly SIMULATED overlays."),
            ],
        },
        {
            "accent": GREEN, "title": "ASSUMPTIONS & LIMITATIONS",
            "items": [
                ("GTFS & Weights: ", "Static GTFS; 40/30/30% POI shares; 60m cut penalty."),
                ("Tag & Render: ", "Missing lit/steps use \"Unverified\" proxy; Docker beats cold-start."),
                ("Pruned ROI & Gate: ", "Static pre-screen seeds MSA; 5-confirm guard is synthetic."),
            ],
        },
    ]
    xs = [36, 258, 480]
    for x, c in zip(xs, cols):
        add_rect(slide, x, 96, 204, 216, fill=WHITE, line=BORDER, line_pt=0.8)
        add_rect(slide, x, 96, 204, 4, fill=c["accent"])
        add_tb(slide, x + 10, 108, 184, 22, [[(c["title"], 10.5, True, c["accent"], "Calibri")]],
               fill=SOFT_BG, anchor=MSO_ANCHOR.MIDDLE, margins=(6, 4, 2, 2))
        add_tb(slide, x + 10, 138, 184, 166, [
            [(lead, 9.5, True, NAVY, "Calibri"), (txt, 9.2, False, BODY, "Calibri")]
            for lead, txt in c["items"]
        ], margins=(4, 4, 0, 0), line_spacing=1.28)

    add_rect(slide, 36, 324, 648, 34, fill=BLUE_TINT, line=BORDER, line_pt=0.75)
    add_rect(slide, 36, 324, 4, 34, fill=NAVY)
    add_tb(slide, 46, 324, 634, 34, [
        [("₹0 Cloud Cost on Render Free Tier (<25 MB RSS << 512 MB)  |  Local Docker/SQLite Fallback  |  Zero Live Infrastructure Risk", 9.0, True, NAVY, "Calibri")]
    ], anchor=MSO_ANCHOR.MIDDLE, margins=(4, 4, 2, 2))


def build_slide7(slide):
    add_tb(slide, 36, 94, 648, 18, [
        [("44.8% Severe Failure Pilot (6 Wards · 29 Corridors) — Standard GPS vs. Path Rakshak Impact", 8.8, True, SLATE, "Calibri")]
    ], margins=(2, 2, 0, 0))

    # Left Card: 4 Visual Comparison Bars (x=36..362, y=116..318)
    add_rect(slide, 36, 116, 326, 202, fill=WHITE, line=BORDER, line_pt=0.8)
    add_rect(slide, 36, 116, 326, 3.5, fill=NAVY)
    add_tb(slide, 46, 122, 306, 16, [
        [("STANDARD GPS  vs.  PATH RAKSHAK  (44.8% SEVERE CUT)", 7.4, True, NAVY, "Consolas")]
    ], margins=(0, 0, 0, 0))

    bars = [
        ("City Access Rescued", "50.0% → 83.3%", 0.500, "50.0%", 0.833, "83.3%"),
        ("Women's Safe-Lit Routes", "77.5% → 100%", 0.775, "77.5%", 1.000, "100%"),
        ("Wheelchair Step-Free", "56.5% → 100%", 0.565, "56.5%", 1.000, "100%"),
        ("ER Delay (Shorter=Better)", "45.4m → 24.5m (-46%)", 1.000, "45.4m", 0.540, "24.5m"),
    ]
    track_w = 226.0
    for idx, (lbl, delta, f_gps, t_gps, f_pr, t_pr) in enumerate(bars):
        ry = 142 + idx * 43
        add_tb(slide, 46, ry, 180, 12, [[(lbl, 8.2, True, NAVY, "Calibri")]], margins=(0, 0, 0, 0))
        add_tb(slide, 224, ry, 128, 12, [[(delta, 8.0, True, GREEN, "Calibri")]], align=PP_ALIGN.RIGHT, margins=(0, 0, 0, 0))

        # GPS bar row
        add_tb(slide, 46, ry + 13, 30, 9, [[("GPS", 6.8, False, SLATE, "Calibri")]], margins=(0, 0, 0, 0))
        add_rect(slide, 78, ry + 14.5, track_w, 6.5, fill=SOFT_BG, line=BORDER, line_pt=0.4)
        add_rect(slide, 78, ry + 14.5, max(8.0, track_w * f_gps), 6.5, fill=RED)
        add_tb(slide, 308, ry + 12.5, 44, 10, [[(t_gps, 7.0, False, RED, "Calibri")]], align=PP_ALIGN.RIGHT, margins=(0, 0, 0, 0))

        # Path Rakshak bar row
        add_tb(slide, 46, ry + 24, 30, 9, [[("Ours", 6.8, True, GREEN, "Calibri")]], margins=(0, 0, 0, 0))
        add_rect(slide, 78, ry + 25.0, track_w, 7.5, fill=SOFT_BG, line=BORDER, line_pt=0.4)
        add_rect(slide, 78, ry + 25.0, max(8.0, track_w * f_pr), 7.5, fill=GREEN)
        add_tb(slide, 308, ry + 23.5, 44, 10, [[(t_pr, 7.0, True, GREEN, "Calibri")]], align=PP_ALIGN.RIGHT, margins=(0, 0, 0, 0))

    # Right Column: 4 Plain-English Human Impact Cards (x=374..684, y=116..318)
    impacts = [
        ("COMMUTERS & WARDS", "Stranded Wards Cut 3 → 1", "Buses bridge broken links; #1 fix reaches 100% access", GREEN),
        ("WOMEN'S NIGHT SAFETY", "100% Lit + Zero-PII Police Ping", "Opt-in toggle alerts patrol #A9F2 with 0 personal IDs", GOLD),
        ("WHEELCHAIR & 108 EMS", "100% Step-Free · 46% Faster ER", "Zero stairs; crowding drops 1.63× → 0.99× smooth flow", CYAN),
        ("TOWN PLANNERS", "Ranks #1 Repair + 5-Confirm Shield", "B4 Culvert (+16.7pp); community reports resist trolls", NAVY),
    ]
    for idx, (tag, title, desc, col) in enumerate(impacts):
        cy = 116 + idx * 52
        add_rect(slide, 374, cy, 310, 46, fill=WHITE, line=BORDER, line_pt=0.8)
        add_rect(slide, 374, cy, 4, 46, fill=col)
        add_tb(slide, 384, cy + 4, 294, 38, [
            [(tag, 6.8, True, col, "Consolas")],
            [(title, 9.2, True, NAVY, "Calibri")],
            [(desc, 7.9, False, BODY, "Calibri")],
        ], margins=(0, 0, 0, 0), line_spacing=1.10)

    # Plain-English Bottom Strip
    add_rect(slide, 36, 326, 648, 30, fill=BLUE_TINT, line=BORDER, line_pt=0.75)
    add_rect(slide, 36, 326, 4, 30, fill=NAVY)
    add_tb(slide, 46, 326, 634, 30, [
        [("100% City Access at 10.3% & 27.6% Cuts  |  24.0 MB RAM on ₹0 Free Cloud  |  66 ms Mean Route (50k Edges)", 8.5, True, NAVY, "Calibri")]
    ], anchor=MSO_ANCHOR.MIDDLE, margins=(4, 4, 1, 1))


def build_slide8(slide):
    roadmap = [
        ("DEC 13–19 · Core", NAVY, ["Offline OSM+GTFS/bus CSR/SQLite baker", "MSA, Safe-Lit & Step-Free MapLibre"]),
        ("DEC 20–25 · R2 MVP", CYAN, ["Pruned Top-3 ROI & 10/30/50% sweeps", "Render deploy, MIT GitHub & 3m video"]),
        ("JAN 30–31 · Finale", GREEN, ["09:00 AM DYPIT Pimpri 24H adaptation", "Local Docker/SQLite offline fallback"]),
    ]
    xs = [36, 258, 480]
    for x, (hdr, col, bullets) in zip(xs, roadmap):
        add_rect(slide, x, 95, 204, 72, fill=WHITE, line=BORDER, line_pt=0.8)
        add_rect(slide, x, 95, 204, 3.5, fill=col)
        add_tb(slide, x + 8, 102, 188, 60, [
            [(hdr, 9.5, True, col, "Calibri")],
            [("• " + bullets[0], 8.2, False, BODY, "Calibri")],
            [("• " + bullets[1], 8.2, False, BODY, "Calibri")],
        ], margins=(2, 2, 0, 0), line_spacing=1.18)

    # Bottom-Left Citations
    add_rect(slide, 36, 178, 316, 180, fill=SOFT_BG, line=BORDER, line_pt=0.8)
    add_rect(slide, 36, 178, 316, 3.5, fill=NAVY)
    add_tb(slide, 44, 186, 300, 166, [
        [("VERIFIED CITATIONS & DATA SOURCES", 9.0, True, NAVY, "Calibri")],
        [("1. Boeing & Ha (2024): ", 8.0, True, NAVY, "Calibri"), ("Transp. Res. Part A, 182:104016 (10.1016/j.tra.2024.104016).", 8.0, False, BODY, "Calibri")],
        [("2. Priyadarshan & Mishra (2026): ", 8.0, True, NAVY, "Calibri"), ("ISPRS Arch., L-4/W1-2026:243–249 (10.5194/isprs-archives-L-4-W1-2026-243-2026).", 8.0, False, BODY, "Calibri")],
        [("3. Jana, Sarkar, Parmar & Saunik (2023): ", 8.0, True, NAVY, "Calibri"), ("Sci. Rep., 13:21239 (10.1038/s41598-023-48713-1; 36-dist t2 23.15m/t4 39.41m) vs. MoHFW/NHM NAS (≤20m urban).", 8.0, False, BODY, "Calibri")],
        [("4. Shah, Viswanath, Vyas & Gadepalli (2017): ", 8.0, True, NAVY, "Calibri"), ("Women & Transport in Indian Cities, ITDP India & Safetipin.", 8.0, False, BODY, "Calibri")],
        [("5. Data: ", 8.0, True, NAVY, "Calibri"), ("Organizer OSM (lit, steps, route=bus), GTFS, POIs & simulated failures.", 8.0, False, BODY, "Calibri")],
    ], margins=(2, 2, 0, 0), line_spacing=1.15)

    # Bottom-Right Guideline #05
    add_rect(slide, 368, 178, 316, 180, fill=BLUE_TINT, line=BORDER, line_pt=0.8)
    add_rect(slide, 368, 178, 316, 3.5, fill=GREEN)
    add_tb(slide, 376, 186, 300, 166, [
        [("GUIDELINE #05 · OPEN-SOURCE & AI DISCLOSURE", 9.0, True, GREEN, "Calibri")],
        [("Project License: ", 8.5, True, NAVY, "Calibri"), ("MIT", 8.5, True, GREEN, "Calibri")],
        [("Open-Source Stack (1-to-1 with Slide 4 & Unstop): ", 8.4, True, NAVY, "Calibri"),
         ("Python (PSF-2.0), SQLite (Public Domain), FastAPI / OSMnx (bake) / React (MIT), MapLibre GL JS (BSD-3-Clause), TypeScript (Apache-2.0), Pure-Python CSR (stdlib); data ODbL (OSM) & open GTFS.", 8.4, False, BODY, "Calibri")],
        [("AI Disclosure: ", 8.4, True, NAVY, "Calibri"),
         ("Gemini / AI assistants used for scaffolding & drafting; all solver math & pilot_sim.py audited by Team Shadow.", 8.4, False, BODY, "Calibri")],
    ], margins=(2, 2, 0, 0), line_spacing=1.24)


def export_pdf_and_pngs():
    import win32com.client
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    ppt_app = win32com.client.Dispatch("PowerPoint.Application")
    try:
        pres = ppt_app.Presentations.Open(OUT_PPTX, WithWindow=False)
        pres.SaveAs(OUT_PDF, 32)  # 32 = ppSaveAsPDF
        pres.Close()
    finally:
        ppt_app.Quit()

    doc = pymupdf.open(OUT_PDF)
    paths = []
    for i, page in enumerate(doc, 1):
        pix = page.get_pixmap(dpi=150)
        p = os.path.join(PREVIEW_DIR, f"slide_{i}.png")
        pix.save(p)
        paths.append(p)
    doc.close()
    return paths


def main():
    prs = Presentation(TEMPLATE)
    builders = [
        build_slide1, build_slide2, build_slide3, build_slide4,
        build_slide5, build_slide6, build_slide7, build_slide8,
    ]
    for slide, fn in zip(prs.slides, builders):
        fn(slide)
    prs.save(OUT_PPTX)
    print("Saved PPTX:", OUT_PPTX, os.path.getsize(OUT_PPTX))
    pngs = export_pdf_and_pngs()
    print("Rendered PNGs:", pngs)


if __name__ == "__main__":
    main()
