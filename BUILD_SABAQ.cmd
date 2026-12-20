@echo off
setlocal
echo === Building Sabaq Chrome Extension (Offline-First) ===

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is required to build from source.
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm is required to build from source.
  exit /b 1
)

echo [1/4] Checking dependencies...
if not exist node_modules (
  call npm install
  if errorlevel 1 exit /b 1
)

echo [2/4] Verifying offline resources...
if not exist resources\dictionary\meta.json (
  echo ERROR: Offline dictionary missing. Run: python ml\preprocessing\fetch_resources.py ^&^& python ml\preprocessing\build_dictionary.py
  exit /b 1
)

echo [3/4] Typechecking and building dist\...
call npm run typecheck
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1

echo [4/4] Packaging release ZIP...
call npm run package
if errorlevel 1 exit /b 1

echo.
echo SUCCESS! Load unpacked from: %cd%\dist
echo Or distribute: %cd%\release\Sabaq-V3.zip
endlocal
