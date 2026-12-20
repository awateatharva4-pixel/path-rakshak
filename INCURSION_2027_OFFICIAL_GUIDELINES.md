# INCURSION 2027 — Official Guidelines, Rules & Template Reference

> **Source:** Extracted directly from `https://www.incursion.tech/problems`, `https://unstop.com` (listing `1806016`), `Incursion2027_Idea_Submission_Template_Final.pptx`, and `Incursion2027_Track5_Survival_City.pdf`.

---

## 1. Key Dates & Rounds (IST)

| Stage | Dates | Fee | Notes |
| :--- | :--- | :--- | :--- |
| **Round 0: Registration & Team Formation** | `11 Nov 2026, 10:00 PM` → `12 Dec 2026, 10:00 PM` | FREE | 2–4 members per team; 1 designated Team Leader; 1 team per participant. |
| **Round 1: PPT Submission** | `06 Dec 2026, 10:00 PM` → `12 Dec 2026, 10:00 PM` | FREE | Single `.pptx` or `.pdf` using official 8-slide template only; 1 submission per team. |
| **Online PPT Evaluation** | `13 Dec 2026, 10:00 PM` → `19 Dec 2026, 10:00 PM` | FREE | Industry & faculty review panel. |
| **Round 2: Working Prototype Submission** | `20 Dec 2026, 10:00 PM` → `25 Dec 2026, 10:00 PM` | FREE | 3–5 min demo video, accessible GitHub repo + README with setup instructions, project details, live demo (if available). |
| **Online Prototype Evaluation** | `25 Dec 2026, 10:00 PM` → `05 Jan 2027, 10:00 PM` | FREE | **Top 50 Finalists Announced:** `6 Jan 2027`. |
| **Round 3: Grand Finale (24-Hour Offline)** | `30 Jan 2027, 09:00 AM` → `31 Jan 2027, 09:00 AM` | **₹899 / shortlisted team** | Top 50 teams only · Dr. D. Y. Patil Institute of Technology, Pimpri, Pune. |

*(Note: Unstop Round 2 body text mentions `25 Dec 2026, 12:00 PM IST` while the stage header/table list `10:00 PM IST` — verify the live portal timer before submitting.)*

---

## 2. Unstop Rules & Eligibility Guidelines

- **Team Size:** `2–4` registered members per team; designate `1` Team Leader.
- **Eligibility:** Undergraduate & Postgraduate students from any discipline (inter-college, cross-branch, and cross-domain teams allowed).
- **One Team / One Submission:** Each participant may belong to only **one** registered team. Only **one** Round 1 submission per team.
- **No Per-PS Quota:** There is no cap or quota on how many teams can pick the same track or problem statement; each team selects **1 track + 1 problem statement**.
- **Fee Policy:** All preliminary rounds (Rounds 0–4) are **completely free**. Only the **Top 50 shortlisted teams** pay the **₹899 per team** finalist confirmation fee.
- **Accuracy & Conduct:** Accurate participant and institutional details are mandatory; all participants must follow organizing committee instructions and code of conduct.

---

## 3. Official 8-Slide PPTX Template Structure

Template file: [Incursion2027_Idea_Submission_Template_Final.pptx](file:///e:/atharva/INCURSION_2027/Incursion2027_Idea_Submission_Template_Final.pptx)  
Format: **`.pptx` or `.pdf`** (strictly using the official 8-slide template only).

1. **Slide 1 · Cover** — Placeholders: `Team Name` | `Track & PS Code` | `Problem Statement Title` | `College / City`
2. **Slide 2 · Problem Statement**
3. **Slide 3 · Proposed Solution**
4. **Slide 4 · Technical Approach**
5. **Slide 5 · Key Features & USP**
6. **Slide 6 · Feasibility & Viability**
7. **Slide 7 · Impact & Benefits**
8. **Slide 8 · Roadmap & References**

### Expected PPT Contents (Unstop Round 1)
- Problem statement and understanding
- Proposed solution and key features
- Proposed system architecture
- Technology stack and implementation approach
- Potential impact and feasibility

### Evaluation Criteria
- **Round 1 (PPT Evaluation):**
  1. Problem Understanding & Clarity
  2. Innovation & Originality
  3. Technical Approach & Architecture
  4. Feasibility & Execution Plan
  5. Real-World Impact & Scalability
- **Round 2 (Prototype Evaluation):**
  - Working Prototype & Functionality (`25%`), Technical Implementation & Code Quality (`20%`), System Architecture & Scalability (`20%`), Innovation & Originality (`15%`), Problem Relevance & Impact (`10%`), Feasibility & Practical Application (`10%`).

---

## 4. Track PDF Participant Guidelines (Page 4 of Official Track Books)

1. **01 Implementation Freedom:** Teams may choose tools, languages, and approaches unless a specific sponsor platform is explicitly required *(note: `SC-1` has no required sponsor platform)*.
2. **02 MVP and Optional Features:** Build a functional prototype. *Suggested Focus Areas* are guidance; the *Objective* and *Must-Show Demo* define the required scope. *Bonus* features are optional.
3. **03 Data and Evaluation:** Use appropriately licensed, synthetic, or organizer-approved data. Document your data sources, assumptions, limitations, and baseline comparisons.
4. **04 Safety and Privacy:** Use controlled simulations, mock services, and approved datasets for sensitive domains. **Do not** use real personal data (PII), real financial actions, external security targets, or live infrastructure.
5. **05 Originality and Ownership:** Follow the event rules, disclose external tools and libraries, and respect third-party licenses. Participants keep ownership of their work, in line with approved sponsor terms.

---

## 5. `SC-1` Official Problem Statement (Pages 6–7, Track 5: Survival City)

- **Title:** *Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures*
- **Hunt For:** Multimodal travel, crowding, women's safety, accessibility.
- **Build On:** GTFS, OSM.
- **01 Background:** Urban transportation networks depend on interconnected roads, bridges, and public transit systems. Natural disasters such as floods and earthquakes can damage critical infrastructure, disrupt routes, and isolate neighborhoods. *(Cites 2024 Transportation Research Part A study simulating 2.4B+ trips across 8,000+ urban areas in 178 countries.)*
- **02 Objective:** Build a system that identifies critical transportation infrastructure, simulates road and transit failures, and determines how a city can maintain connectivity during disruptions. Measure how failures affect access to essential destinations and demonstrate strategies to restore/maintain mobility.
- **03 Suggested Focus Areas:**
  - Identify critical roads, bridges, and transit connections whose failure could isolate neighborhoods.
  - Simulate infrastructure failures (floods, damaged roads, unavailable transit routes).
  - Develop alternative multimodal routes using available road and public transportation networks.
  - Analyze and visualize changes in city connectivity and accessibility before and after disruptions.
- **04 Data & Tools:**
  - Common road-network snapshot (OSM + GTFS), list of essential destinations (hospitals, schools, markets), and simulated infrastructure failures provided by organizers (real-time external feeds not required).
  - Synthetic failure/road-closure scenarios of your own to extend the common set.
- **05 Must-Show Demo:**
  - Simulate multiple infrastructure failures on a city map; show affected neighborhoods and inaccessible essential destinations; compare network connectivity and travel accessibility before and after applying a recovery strategy.
  - **Suggested Metrics:** Percentage of locations still connected to essential facilities; Number of isolated neighborhoods; Average travel time before and after disruption; Improvement in network connectivity.
- **06 Bonus:**
  - Women's-safety and accessibility layers (lighting, step-free routes) in the recovery plan.
  - A ranked list of the bridges and links most worth strengthening.
  - An interactive what-if control for failure severity.
- **07 Problem Validation / Sources:** `https://www.sciencedirect.com/science/article/abs/pii/S0965856424000648`
