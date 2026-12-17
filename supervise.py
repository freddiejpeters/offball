"""Keep only our own local demo processes alive. Stop everything with Ctrl-C."""
import fcntl, os, subprocess, signal, socket, sys, time, threading, shutil
from pathlib import Path
from storage import STATE,ROOT

os.chdir(ROOT)
stop=threading.Event()
for sig in (signal.SIGTERM,signal.SIGINT): signal.signal(sig,lambda *_:stop.set())

def occupied(port):
    with socket.socket() as s:
        s.settimeout(.2)
        return s.connect_ex(('127.0.0.1',port))==0

def spawn(cmd,log):
    return subprocess.Popen(cmd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)

def end(p):
    if p and p.poll() is None:
        p.terminate()
        try: p.wait(5)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()

def main():
    lock=(STATE/'launch.lock').open('a')
    try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError: sys.exit('OFFBALL is already running. Open http://127.0.0.1:8787')
    if not shutil.which('temporal'): sys.exit('Install the Temporal CLI first.')
    for port in (7326,8326,8787):
        if occupied(port): sys.exit(f'Port {port} is already in use. No existing processes were touched.')
    server=app=None
    tlog=(STATE/'temporal.log').open('a')
    alog=(STATE/'app.log').open('a')
    check='--skip-check' not in sys.argv
    server_cmd=['temporal','server','start-dev','--ip','127.0.0.1','--ui-ip','127.0.0.1',
                '--port','7326','--ui-port','8326','--db-filename',str(STATE/'temporal.db'),'--ui-disable-news-fetch']
    failures=0
    try:
        while not stop.is_set():
            if not server or server.poll() is not None:
                print('Starting local Temporal with persistent history…')
                server=spawn(server_cmd,tlog)
                for _ in range(80):
                    if server.poll() is not None: sys.exit('Server exited. Check .state/temporal.log')
                    if stop.wait(.25): return
                    if occupied(7326) and occupied(8326): break
                else: sys.exit('Temporal startup timed out. Check .state/temporal.log')
                if stop.wait(.6): return
            if not app or app.poll() is not None:
                if app:
                    failures+=1
                    print((STATE/'app.log').read_text(errors='replace')[-1100:])
                    if failures>=3: sys.exit('Check .state/app.log. OFFBALL stopped after three startup failures.')
                    if stop.wait(1): return
                if check: print('Running a real worker crash test. This takes a few seconds…')
                app=spawn([sys.executable,'-u','app.py']+(['--check'] if check else []),alog)
                for _ in range(220):
                    if stop.wait(.25): return
                    if app.poll() is not None or server.poll() is not None: break
                    if occupied(8787):
                        if check: print('PASS · worker replaced · 6 offline minutes · 16 signals · 1 debrief')
                        print('OFFBALL   http://127.0.0.1:8787   |   Temporal   http://127.0.0.1:8326')
                        print('Keep Terminal open. Press Ctrl-C to stop.')
                        check=False
                        failures=0
                        break
                else: sys.exit('Startup timed out. Check .state/app.log')
            stop.wait(.5)
    finally:
        end(app)
        end(server)
        alog.close()
        tlog.close()
if __name__=='__main__': main()
