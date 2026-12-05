@echo off
setlocal
title 信任本地证书（仅本机开发用）
cd /d "%~dp0"

if not exist "certs\localhost-v2.cer" (
    echo.
    echo   [!] 还没有证书文件。
    echo       请先双击「启动本地服务.bat」，首次启动会自动生成 certs\localhost-v2.cer。
    echo.
    if not "%EC_NO_PAUSE%"=="1" pause
    exit /b 1
)

echo   正在把本地证书加入"当前用户 -> 受信任的根证书颁发机构" ...
certutil -addstore -user -f Root "certs\localhost-v2.cer"
if errorlevel 1 (
    echo.
    echo   安装失败。可以手动双击 certs\localhost-v2.cer，选择"安装证书" -
    echo   "当前用户" - "受信任的根证书颁发机构"。
    echo.
    if not "%EC_NO_PAUSE%"=="1" pause
    exit /b 1
)

echo.
echo   成功：本地证书已加入受信任根。
echo   请完全关闭浏览器再重新打开（不是只关标签页），https://127.0.0.1:8787 就不会再提示不安全。
echo.
if not "%EC_NO_PAUSE%"=="1" pause
