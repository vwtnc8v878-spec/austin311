# ATX 311 Results Agent

ATX 311 Results Agent improves the 311 service Austin already has. It reads the official `Austin 311 Public Data` result table from the City of Austin open data portal and turns observed service history into resident guidance, staff triage, operational intelligence, and product opportunities.

## Official Data Source

- Dataset: `Austin 311 Public Data`
- Socrata id: `xwdj-i9he`
- Portal: `https://data.austintexas.gov`
- About page: `https://data.austintexas.gov/Utilities-and-City-Services/Austin-311-Public-Data/xwdj-i9he/about_data`
- Attribution: `City of Austin, Texas - data.austintexas.gov`
- License: Public Domain
- Refresh cadence: daily at 8:00am
- Coverage: records begin in 2014

## Where AI Works

- **Live data tools:** always on. The server queries Austin 311 records, aggregates service demand, detects rising signals, checks repeat locations, and searches matching resident records.
- **AI planning:** enabled when `OPENAI_API_KEY` is set. The model receives the live dashboard JSON and returns a structured action brief for residents, staff, and product planning.
- **Public response pack:** enabled when `OPENAI_API_KEY` is set. The model combines live Austin 311 matches with the deterministic file/follow/wait decision and generates resident copy, hotline language, a public post, and a city brief.
- **Human-facing outputs:** the app displays recommended interventions, resident language, operations steps, public-facing responses, and business-ready service ideas.

Without an API key, the app still uses live Austin data and deterministic analysis. The UI shows `AI mode: No key` so the demo is honest.

## What It Does

- Pulls live Austin 311 result aggregates since January 1, 2025.
- Ranks top service request types, status outcomes, intake channels, council districts, and recent public records.
- Detects rising signals by comparing the most recent 30 days with the prior 30 days.
- Finds repeat-location clusters and active backlog by request type.
- Gives residents a real **File / Follow / Wait** recommendation from matching public records.
- Generates a live AI public-response pack for a resident issue and location, including resident copy, hotline language, a public update, and city-facing notes.
- Generates city operations briefs and business-model ideas from observed service patterns.

## Agent Team

- **Signal Agent:** detects spikes, repeat locations, duplicate pressure, and active backlog.
- **Resident Advocate:** turns public 311 records into file/follow/wait guidance.
- **City Ops Agent:** creates council district watchlists and department intervention briefs.
- **Product Agent:** turns recurring service patterns into configurable features other cities could adopt.
- **Revenue Agent:** identifies deflection, workload, and reporting value that can support a sustainable business.

## Demo Script

1. Open `http://localhost:4173`.
2. Point to the source panel: this is built on Austin's existing 311 service results.
3. Show **Data mode** and **AI mode**.
4. Show rising signals, repeat locations, open backlog, and the multi-agent operating model.
5. Use the public-track workflow with `parking violation` and `705 COLORADO ST`; it should recommend **FOLLOW** when a matching open public record exists and generate resident/public/city copy.
6. Pick a focus such as `Duplicate prevention` or `Council district hotspots`.
7. Click **Generate results brief**.

## Run

```bash
npm run dev
```

Run with real AI planning:

```bash
OPENAI_API_KEY=... npm run dev
```
