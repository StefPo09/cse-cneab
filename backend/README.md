## Pornire rapidă în Git Bash

Din rădăcina proiectului:

```bash
cd backend
rm -rf .venv
python -m venv .venv
source .venv/Scripts/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python run.py
```

La pornire, `run.py` aplică automat migrările bazei de date. API-ul va fi disponibil la http://localhost:8000, iar documentația la http://localhost:8000/docs.