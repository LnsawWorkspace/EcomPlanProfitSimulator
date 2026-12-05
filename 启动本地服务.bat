@echo off
setlocal
title 全场景单品推演 - 本地服务
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto NONODE

echo.
echo   正在启动本地 HTTPS 服务...
echo   关闭此窗口即停止服务。
echo.

node "%~dp0serve.js" %*
if errorlevel 1 goto FAILED
goto END

:NONODE
echo.
echo   [错误] 没有找到 Node.js。
echo   请先安装 Node.js，并确保 node 命令在 PATH 中。
echo   下载地址: https://nodejs.org/
echo.
pause
goto END

:FAILED
echo.
echo   服务异常退出。请查看上面的错误信息。
pause

:END
endlocal
