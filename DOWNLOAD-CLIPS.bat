@echo off
setlocal EnableExtensions
title Away in a Wager - clip downloader
cd /d "%~dp0"

rem  Double-click to download every clip on the list into the clips folder.
rem  The list comes from the game's GitHub repo each time, so new clips show up by themselves.
rem  Clips you already have are skipped, so it's safe to run as often as you like.

set "LIST_URL=https://raw.githubusercontent.com/jak2222/away-in-a-wager/main/clips-to-download.csv"
set "TOOLS=%~dp0tools"
set "YTDLP=%TOOLS%\yt-dlp.exe"
set "FFEXE="
set /a GOT=0, HAD=0, FAILED=0
set "FAILED_LIST="

if not exist "clips" mkdir "clips"
if not exist "%TOOLS%" mkdir "%TOOLS%"

echo.
echo   AWAY IN A WAGER  -  clip downloader
echo   ===================================
echo.

where curl >nul 2>nul || goto :no_curl

rem ---------------------------------------------------------------- tools (first run only)
if exist "%YTDLP%" goto :have_ytdlp
echo   First run: fetching yt-dlp, the free video downloader, from its official GitHub page...
curl -fL --progress-bar -o "%YTDLP%" "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
if errorlevel 1 goto :tool_failed
goto :ytdlp_ready
:have_ytdlp
echo   Checking yt-dlp is up to date...
"%YTDLP%" -U >nul 2>nul
:ytdlp_ready

call :find_ffmpeg
if defined FFEXE goto :ffmpeg_ready
echo.
echo   First run: fetching ffmpeg, which stitches Reddit's video and sound together.
echo   It's a big download, but it only happens once...
curl -fL --progress-bar -o "%TOOLS%\ffmpeg.zip" "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip"
if errorlevel 1 goto :tool_failed
echo   Unpacking ffmpeg...
tar -xf "%TOOLS%\ffmpeg.zip" -C "%TOOLS%"
del "%TOOLS%\ffmpeg.zip" >nul 2>nul
call :find_ffmpeg
if not defined FFEXE goto :tool_failed
:ffmpeg_ready

rem ---------------------------------------------------------------- the list
echo.
echo   Getting the latest clip list...
curl -fsSL -o "clips-to-download.new" "%LIST_URL%" >nul 2>nul
if exist "clips-to-download.new" (
  for %%S in ("clips-to-download.new") do if %%~zS GTR 10 move /y "clips-to-download.new" "clips-to-download.csv" >nul
)
if exist "clips-to-download.new" del "clips-to-download.new" >nul 2>nul
if not exist "clips-to-download.csv" goto :no_list
echo.

rem ---------------------------------------------------------------- download
for /f "usebackq skip=1 tokens=1,2 delims=," %%A in ("clips-to-download.csv") do call :get "%%~A" "%%~B"

echo.
echo   ===================================
echo   New: %GOT%    Already had: %HAD%    Failed: %FAILED%
if %FAILED% GTR 0 echo   These didn't download: %FAILED_LIST%
if %FAILED% GTR 0 echo   Run it again in a bit. If they still fail, the post may be deleted or Reddit is blocking it.
echo.
echo   The videos are in the clips folder next to this file.
echo   On the night, click "Load clips folder" on the host screen and pick that folder.
echo.
start "" "%~dp0clips"
pause
exit /b 0

rem ================================================================ one clip
:get
set "ID=%~1"
set "URL=%~2"
if "%ID%"=="" goto :eof
if "%URL%"=="" goto :eof
if exist "clips\%ID%.mp4" (
  echo   %ID%   already got it
  set /a HAD+=1
  goto :eof
)
echo   %ID%   downloading...
"%YTDLP%" --quiet --no-warnings --progress --no-playlist --ffmpeg-location "%FFEXE%" -f "bv*[vcodec^=avc1]+ba/bv*+ba/b" --merge-output-format mp4 --remux-video mp4 -o "clips\%ID%.%%(ext)s" "%URL%"
if not exist "clips\%ID%.mp4" if exist "%APPDATA%\Mozilla\Firefox\Profiles" (
  echo   %ID%   trying again with your Firefox login...
  "%YTDLP%" --quiet --no-warnings --progress --no-playlist --cookies-from-browser firefox --ffmpeg-location "%FFEXE%" -f "bv*[vcodec^=avc1]+ba/bv*+ba/b" --merge-output-format mp4 --remux-video mp4 -o "clips\%ID%.%%(ext)s" "%URL%"
)
if exist "clips\%ID%.mp4" (
  echo   %ID%   done
  set /a GOT+=1
) else (
  echo   %ID%   FAILED
  set /a FAILED+=1
  set "FAILED_LIST=%FAILED_LIST% %ID%"
)
goto :eof

:find_ffmpeg
set "FFEXE="
for /f "delims=" %%F in ('where /r "%TOOLS%" ffmpeg.exe 2^>nul') do set "FFEXE=%%F"
goto :eof

rem ================================================================ problems
:no_curl
echo   This PC doesn't have curl, which comes with Windows 10 and 11.
echo   Ask Sky for another way to get the clips.
pause
exit /b 1

:tool_failed
echo.
echo   Couldn't fetch the download tools. Check the internet connection and try again.
pause
exit /b 1

:no_list
echo   Couldn't get the clip list, and there isn't a copy next to this file.
pause
exit /b 1
