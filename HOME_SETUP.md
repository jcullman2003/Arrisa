# Arrisa: First-Time Home Setup (quick version)

> Reading this on github.com? Download **HOME_SETUP.html** (open it → **⋯ → Download**) and open it in your browser for the full checklist with copy buttons. Or just follow the steps below.

All commands go into **PowerShell** (Start → type `PowerShell`).

## 1. Install Git
```powershell
winget install --id Git.Git -e --source winget
```
**Close PowerShell and open a new window**, then check it:
```powershell
git --version
```

## 2. Tell Git who you are (one time)
```powershell
git config --global user.name "Jeremy Cullman"
git config --global user.email "YOUR_GITHUB_EMAIL"
```

## 3. Make the folder and clone
```powershell
New-Item -ItemType Directory -Force -Path "D:\AI"
cd D:\AI
git clone https://github.com/jcullman2003/Arrisa.git arrisa
```
Sign in to GitHub in the browser window that pops up (the repo is private).

## 4. Check it, then continue
```powershell
cd D:\AI\arrisa
dir
notepad SETUP_GUIDE.md
```
Follow **SETUP_GUIDE.md** from Phase 0.

## Updates later
```powershell
cd D:\AI\arrisa
git pull
```
