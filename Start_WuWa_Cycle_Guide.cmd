@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node_modules" (
  echo [WuWa Cycle Guide] 의존성을 처음 설치합니다...
  call npm.cmd install
)
if not exist "dist\index.html" (
  echo [WuWa Cycle Guide] 프로덕션 번들을 빌드합니다...
  call npm.cmd run build
)
echo [WuWa Cycle Guide] Electron 데스크톱 앱을 실행합니다...
start "" cmd /c "npx.cmd electron ."
