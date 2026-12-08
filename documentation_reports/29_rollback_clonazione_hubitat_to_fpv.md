# Guida di Rollback Dinamico — Clonazione Hubitat (`619403`) ➔ Flower Power Village (`366879`)

> **Data Creazione**: 2026-12-08 | **Stato Operativo**: Tutte le **91 tariffe** clonate su `366879` (`971315`–`971412`) sono **100% sigillate chiuse** (`stopSells: true, closed: true, closedArrival: true, closedDeparture: true, availability: 0`, 365 giorni) in attesa della mappatura Booking.com di Red.

---

## 1. Rollback Nomi Camere Madri su Hubitat (`619403`)
Per ripristinare i nomi originali eseguire `PATCH /connect/rest/v1/roomrates/619403/{id}`:

| ID Hubitat (`619403`) | Nome Attuale | Nome Originale | Nuovo ID Madre FPV (`366879`) |
|---|---|---|---|
| `293963` | `Room 1 2` | `Room 1` | `971315` |
| `293959` | `Room 2 2` | `Room 2` | `971317` |
| `293948` | `Room 3 2` | `Room 3` | `971319` |
| `293945` | `Room 4 2` | `Room 4` | `971321` |
| `293943` | `Room 5 2` | `Room 5` | `971323` |
| `293951` | `Lodge 1 2` | `Lodge 1` | `971325` |
| `883795` | `Lodge 2 2` | `Lodge 2` | `971327` |

---

## 2. Mappa Completa delle 91 Tariffe Clonate su Flower Power Village (`366879`)

| # | ID Hubitat (`619403`) | Nuovo ID FPV (`366879`) | Nome | Tipo | Parent FPV |
|---|---|---|---|---|---|
| 1 | `293963` | `971315` | Room 1 | Madre | - |
| 2 | `293959` | `971317` | Room 2 | Madre | - |
| 3 | `293948` | `971319` | Room 3 | Madre | - |
| 4 | `293945` | `971321` | Room 4 | Madre | - |
| 5 | `293943` | `971323` | Room 5 | Madre | - |
| 6 | `293951` | `971325` | Lodge 1 | Madre | - |
| 7 | `883795` | `971327` | Lodge 2 | Madre | - |
| 8 | `449678` | `971329` | Room 1 BE | Derivata | `971315` |
| 9 | `422300` | `971330` | R1 7d | Derivata | `971315` |
| 10 | `332735` | `971331` | R1 Main bnb-7d | Derivata | `971315` |
| 11 | `332737` | `971332` | R1 Main bnb-14d | Derivata | `971315` |
| 12 | `921889` | `971333` | R1 AGD AC-7d | Derivata | `971315` |
| 13 | `921890` | `971334` | R1 AGD AC-14d | Derivata | `971315` |
| 14 | `297033` | `971335` | R1 AirBnB | Derivata | `971315` |
| 15 | `331976` | `971336` | R1 AC7d | Derivata | `971315` |
| 16 | `331977` | `971337` | R1 AC14d | Derivata | `971315` |
| 17 | `449684` | `971338` | Room 2 BE | Derivata | `971317` |
| 18 | `422296` | `971339` | R2 7d | Derivata | `971317` |
| 19 | `332739` | `971340` | R2 Main bnb-7d | Derivata | `971317` |
| 20 | `332741` | `971341` | R2 Main bnb-14d | Derivata | `971317` |
| 21 | `921891` | `971342` | R2 AGD AC-7d | Derivata | `971317` |
| 22 | `921900` | `971343` | R2 AGD AC-14d | Derivata | `971317` |
| 23 | `297032` | `971344` | R2 AirBnB | Derivata | `971317` |
| 24 | `331966` | `971345` | R2 AC7d | Derivata | `971317` |
| 25 | `331967` | `971346` | R2 AC14d | Derivata | `971317` |
| 26 | `449699` | `971347` | Room 3 BE | Derivata | `971319` |
| 27 | `422293` | `971348` | R3 7d | Derivata | `971319` |
| 28 | `332757` | `971349` | R3 Main bnb-7d | Derivata | `971319` |
| 29 | `332743` | `971350` | R3 Main bnb-14d | Derivata | `971319` |
| 30 | `921892` | `971351` | R3 AGD AC-7d | Derivata | `971319` |
| 31 | `921893` | `971352` | R3 AGD AC-14d | Derivata | `971319` |
| 32 | `297028` | `971353` | R3 AirBnB | Derivata | `971319` |
| 33 | `331968` | `971354` | R3 AC7d | Derivata | `971319` |
| 34 | `331969` | `971355` | R3 AC14d | Derivata | `971319` |
| 35 | `449724` | `971356` | Room 4 BE | Derivata | `971321` |
| 36 | `422265` | `971357` | R4 7d | Derivata | `971321` |
| 37 | `332746` | `971358` | R4 Main bnb-7d | Derivata | `971321` |
| 38 | `332759` | `971359` | R4 Main bnb-14d | Derivata | `971321` |
| 39 | `921894` | `971360` | R4 AGD AC-7d | Derivata | `971321` |
| 40 | `921895` | `971361` | R4 AGD AC-14d | Derivata | `971321` |
| 41 | `297029` | `971362` | R4 AirBnB | Derivata | `971321` |
| 42 | `331970` | `971363` | R4 AC7d | Derivata | `971321` |
| 43 | `331971` | `971364` | R4 AC14d | Derivata | `971321` |
| 44 | `449730` | `971365` | Room 5 BE | Derivata | `971323` |
| 45 | `422213` | `971366` | R5 7d | Derivata | `971323` |
| 46 | `332763` | `971367` | R5 Main bnb-7d | Derivata | `971323` |
| 47 | `332765` | `971368` | R5 Main bnb-14d | Derivata | `971323` |
| 48 | `921896` | `971369` | R5 AGD AC-7d | Derivata | `971323` |
| 49 | `921897` | `971370` | R5 AGD AC-14d | Derivata | `971323` |
| 50 | `297031` | `971371` | R5 AirBnB | Derivata | `971323` |
| 51 | `331972` | `971372` | R5 AC7d | Derivata | `971323` |
| 52 | `331973` | `971373` | R5 AC14d | Derivata | `971323` |
| 53 | `449736` | `971374` | Lodge 1 BE | Derivata | `971325` |
| 54 | `422149` | `971375` | Lodge 1 7d | Derivata | `971325` |
| 55 | `332767` | `971376` | Lodge 1 Main bnb-7d | Derivata | `971325` |
| 56 | `332769` | `971377` | Lodge 1 Main bnb-14d | Derivata | `971325` |
| 57 | `921884` | `971378` | Lodge 1 AGD AC-7d | Derivata | `971325` |
| 58 | `921885` | `971379` | Lodge 1 AGD AC-14d | Derivata | `971325` |
| 59 | `297030` | `971380` | Lodge 1 AirBnB | Derivata | `971325` |
| 60 | `331974` | `971381` | Lodge 1 AC7d | Derivata | `971325` |
| 61 | `422157` | `971382` | Lodge 1 AC14d | Derivata | `971325` |
| 62 | `923905` | `971383` | Lodge 2 BE | Derivata | `971327` |
| 63 | `916110` | `971384` | Lodge 2 7d | Derivata | `971327` |
| 64 | `916109` | `971385` | Lodge 2 Main bnb-7d | Derivata | `971327` |
| 65 | `916107` | `971386` | Lodge 2 Main bnb-14d | Derivata | `971327` |
| 66 | `921886` | `971387` | Lodge 2 AGD AC-7d | Derivata | `971327` |
| 67 | `921887` | `971388` | Lodge 2 AGD AC-14d | Derivata | `971327` |
| 68 | `916103` | `971389` | Lodge 2 AirBnB | Derivata | `971327` |
| 69 | `916114` | `971390` | Lodge 2 AC7d | Derivata | `971327` |
| 70 | `916105` | `971391` | Lodge 2 AC14d | Derivata | `971327` |
| 71 | `421505` | `971392` | R1 AirBnB AC | Derivata | `971335` |
| 72 | `916818` | `971393` | R1 AC bnb-7d | Derivata | `971336` |
| 73 | `916402` | `971394` | R1 AC bnb-14d | Derivata | `971337` |
| 74 | `421506` | `971395` | R2 AirBnB AC | Derivata | `971344` |
| 75 | `332119` | `971396` | R2 AC bnb-7d | Derivata | `971345` |
| 76 | `332134` | `971397` | R2 AC bnb-14d | Derivata | `971346` |
| 77 | `421507` | `971398` | R3 AirBnB AC | Derivata | `971353` |
| 78 | `332121` | `971399` | R3 AC bnb-7d | Derivata | `971354` |
| 79 | `332136` | `971400` | R3 AC bnb-14d | Derivata | `971355` |
| 80 | `421508` | `971401` | R4 AirBnB AC | Derivata | `971362` |
| 81 | `332123` | `971402` | R4 AC bnb-7d | Derivata | `971363` |
| 82 | `332138` | `971403` | R4 AC bnb-14d | Derivata | `971364` |
| 83 | `421509` | `971404` | R5 AirBnB AC | Derivata | `971371` |
| 84 | `332125` | `971405` | R5 AC bnb-7d | Derivata | `971372` |
| 85 | `332140` | `971406` | R5 AC bnb-14d | Derivata | `971373` |
| 86 | `421510` | `971407` | Lodge 1 AC AirBnB | Derivata | `971380` |
| 87 | `332129` | `971408` | Lodge 1 AC  bnb-7d | Derivata | `971381` |
| 88 | `332142` | `971409` | Lodge 1 AC bnb-14d | Derivata | `971382` |
| 89 | `916104` | `971410` | Lodge 2 AC AirBnB | Derivata | `971389` |
| 90 | `916829` | `971411` | Lodge 2 AC bnb-7d | Derivata | `971390` |
| 91 | `916830` | `971412` | Lodge 2 AC bnb-14d | Derivata | `971391` |

---

## 3. Rollback Prenotazioni Specchio (`[MIRROR_SYNC]`) & Supabase
- Su Octorate `366879`: filtrare le prenotazioni con `refer.startsWith("MIRROR-")` e `privateNotes.includes("Origine Hubitat 619403")` ed eliminarle/cancellarle.
- Su Supabase (`telegram_config`):
```sql
DELETE FROM telegram_config
WHERE id IN ('active_hubitat_source_v1', 'hubitat_standby_calendar_sync_lock_v1')
   OR id LIKE 'hubitat_mirror_res_%' OR id LIKE 'hubitat_mirror_target_%';
```
