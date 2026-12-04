# Sent-Up Marks Register (Class 10 + Class 12)

This project contains **two apps**: Class 10 (site root, `index.html`) and **Class 12 – Science / Arts / Commerce** (`class12/index.html`, see the Class 12 section below).

A small web app for **marks entry** and the **Sent-Up marks register report**
(same layout as the school's `10th-SENTUP-FORMAT` sheet) with **PDF** and **Excel** export.

* **Master data comes from a Google Sheet** – school name, UDISE code, titles, students, subjects,
  full marks, theory / practical columns, pass %, footer text.
* **Marks are saved back to the same Google Sheet** (through a small Google Apps Script, protected by a PIN).
* **Hosted free on GitHub Pages** – plain HTML/JS, no build step, works on phone and laptop.

```
 Browser (GitHub Pages)  ──►  Google Apps Script (PIN)  ──►  Google Sheet
   marks entry, report          reads masters / saves marks     Config · Subjects · Students · Marks
```

---

## Setup (about 15 minutes)

### 1. Create the Google Sheet
1. Take **`SentUp-Masters-for-GoogleSheet.xlsx`** (delivered next to this project, *not inside it*).
2. Upload it to Google Drive → open it with **Google Sheets** (File ▸ *Save as Google Sheets*).
3. Check the tabs: `Config`, `Subjects`, `Students`, `Marks`. Keep tab names and first-row headings unchanged.

| Tab | What you edit |
|---|---|
| **Config** | School name, UDISE, school code, Hindi title line, exam name, pass %, footer (signature) text, `EntryLocked` |
| **Subjects** | One row per *marks column*: Component (THEORY / PRACTICAL), Header text, SubHeader, FullMarks, InAggregate (Y/N), InResult (Y/N), ColNo |
| **Students** | One row per student: RegNo, names, DOB, Gender (MALE/FEMALE), Type (REGULAR/PRIVATE) |
| **Marks** | Filled by the app (you may paste marks here too). `AB` = absent |

Two rows with the **same Header** and a SubHeader (e.g. `SSC-20` → `LIT. ACT.` + `PR. WO`) are merged into one heading in the report.

### 2. Add the Apps Script (the "API")
1. In the Sheet: **Extensions ▸ Apps Script**.
2. Delete the sample code, paste the whole of **`apps-script/Code.gs`**, press **Save**.
3. Go back to the Sheet and **reload the page** – a new menu **Sent-Up** appears.
   Choose **Sent-Up ▸ Set / change PIN…** and type a PIN (6+ characters). Give this PIN to the teachers.
4. In Apps Script: **Deploy ▸ New deployment ▸ ⚙ Web app**
   * Execute as: **Me**
   * Who has access: **Anyone**
   * Deploy ▸ authorise when asked ▸ **copy the Web app URL** (ends with `/exec`).

> "Anyone" only means the URL can be called – every request still needs the PIN, otherwise it returns *Wrong PIN*.
> If you change `Code.gs` later: Deploy ▸ **Manage deployments** ▸ ✏ ▸ Version: *New version* ▸ Deploy.

### 3. Put the URL in the app
Open **`config.js`** and paste the URL:
```js
window.SU_CONFIG = { API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec', AUTOSAVE_SECONDS: 3 };
```

### 4. Publish on GitHub
```bash
git init
git add .
git commit -m "Sent-up marks register"
git branch -M main
git remote add origin https://github.com/<your-user>/<your-repo>.git
git push -u origin main
```
Then on GitHub: **Settings ▸ Pages ▸ Build and deployment ▸ Source = GitHub Actions**.
The included workflow (`.github/workflows/pages.yml`) publishes the site; it will be at
`https://<your-user>.github.io/<your-repo>/`.
(Alternative without Actions: Settings ▸ Pages ▸ *Deploy from a branch* ▸ `main` / `(root)`.)

---

## Using the app
* **Marks Entry** – on a phone the default is **Cards**: tap a student, a full-screen sheet opens with big number boxes (Enter = next box, **AB** button for absent, Prev/Next student, live aggregate and result; the phone's Back button closes it). Search and the All / Pending / Done / Errors chips filter the list. On a laptop use **Grid** (switch with the Cards/Grid toggle): type marks in the grid. `Enter` / `↑` `↓` / `Tab` move between cells (Enter direction is selectable),
  `AB` = absent. Values above the full marks turn red and are not saved. Aggregate and Result update instantly.
  Entries auto-save a few seconds after you stop typing (and unsaved entries survive a refresh).
* **Report** – on-screen preview of the register, then **Download PDF**, **Download Excel**, or **Print**.
  The Excel file reproduces the school format (merged headings, rotated labels, borders, A4 landscape, print titles,
  aggregate formulas, signature footer).
* **Lock** – set `EntryLocked` = `TRUE` in `Config` (or menu *Sent-Up ▸ Lock marks entry*) to stop all saving.

### How Aggregate and Result are calculated
* **Aggregate** = sum of the columns whose `InAggregate` = `Y` (your sheet counted MIL, SIL, MATH, SCI, SSC theory + SCI, SSC practical, so ENG and the optional subject are `N`).
* **Result** – for every subject with `InResult` = `Y`, *(theory + practical)* must be at least `PassPercent`% of its full marks
  → **Pass**, otherwise **Fail**; `AB` in any such subject → **Absent**; blank until all those marks are entered.
  Change the rule by editing `InResult` / `PassPercent`, or adjust `SU.compute` in `js/model.js`.

## Try it without Google (demo mode)
Leave `API_URL` empty in `config.js` and open the site: it loads fake sample students and stores marks only in the browser.
```bash
python3 -m http.server 8000     # then open http://localhost:8000
```

## Privacy
* The repository contains **no real student data** (the demo data is fake). Real data stays in your Google Sheet.
* `.gitignore` blocks `*.xlsx` so the masters workbook is not committed by accident.
* Keep the PIN private; change it from the *Sent-Up* menu whenever staff change.

## Project layout
```
index.html  config.js  css/style.css
js/model.js         parsing, aggregate/result engine, report layout
js/api.js           Apps Script client (+ demo mode)
js/app.js           entry grid, autosave, report preview
js/export-xlsx.js   Excel export (ExcelJS)
js/export-pdf.js    PDF export (jsPDF; Hindi text rendered by the browser)
apps-script/Code.gs backend for the Google Sheet
vendor/             ExcelJS + jsPDF (bundled, MIT) – no CDN needed
```


---

# Class 12 (Science / Arts / Commerce)

Open `https://<your-user>.github.io/<your-repo>/class12/`.

* A **Stream dropdown** (Science / Arts / Commerce) at the top filters the students, the entry screens and the report.
* Every student has **their own subjects** (2 compulsory languages, 3 electives, up to 2 additional subjects), picked from the
  *Subjects* catalogue, so each student's theory / practical full marks are different. The entry sheet shows exactly the boxes that apply.
* **Report / PDF / Excel** follow your `93121-SCIENCE` format: Hindi title with the stream name, +2 School Code / Name rows,
  compulsory language, elective (theory – practical – total), aggregate & result (`339 /PASS`), additional subjects, result column,
  signature line. One file per stream, e.g. `93121-SCIENCE.xlsx` / `.pdf`.

### Setup (same steps as Class 10, with its own Sheet)
1. Upload **`SentUp12-Masters-for-GoogleSheet.xlsx`** to Google Drive and open it as a Google Sheet (a *separate* Sheet from Class 10).
2. Extensions ▸ Apps Script ▸ paste **`apps-script/Code12.gs`** ▸ Save ▸ reload the Sheet ▸ **Sent-Up ▸ Set / change PIN…** ▸
   Deploy ▸ New deployment ▸ Web app (Execute as *Me*, access *Anyone*) ▸ copy the `/exec` URL.
3. Paste the URL in **`class12/config.js`** (`API_URL`). Push to GitHub – the same Pages workflow publishes both apps.

### Tabs of the Class 12 Sheet
| Tab | Purpose |
|---|---|
| **Subjects** | Catalogue: `SubjectName`, `PrintName` (short name printed rotated in the register), `TheoryFull`, `PracticalFull` (0 = no practical) |
| **Students** | `RegNo, StudentName, MotherName, FatherName, Gender (M/F), Stream, Lang1, Lang2, Elective1-3, Additional1-2` – **stream and subjects are dropdowns** fed from *Subjects* |
| **Marks** | Written by the app: `L1, L2, E1_T, E1_P … A2_P` (theory `_T` / practical `_P`) |
| **Config** | School name & code, Hindi title (`{STREAM}` placeholder), pass %, footer text, aggregate / result slots |

### Rules (all editable in `Config`)
* **Aggregate** = L1 + L2 + E1 + E2 + E3 totals (`AggregateSlots`) – additional subjects are shown but not added, as in your sheet.
* **Result** – each slot in `ResultSlots` must reach `PassPercent`% in theory **and** in practical (`PassEachComponent = TRUE`);
  set it to `FALSE` to test only the subject total. `AB` anywhere → *Absent*. Shown as `339 /PASS`, `120 /FAIL`.
* The three name lines follow `NameBlockOrder` (default Name, Mother, Father, matching the column headings).
