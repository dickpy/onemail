@echo off
echo %* > "%TEMP%\onemail-fake-claude-args.txt"
set /p IGNORED=
echo {"type":"assistant","message":{"content":[{"type":"text","text":"OK"}]}}
echo {"type":"result","subtype":"success","result":"OK","usage":{"input_tokens":12,"output_tokens":2}}
