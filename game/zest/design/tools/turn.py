"""Runs one command while holding its processes near one core. Called by turn.sh, which owns the lock."""
import os, signal, subprocess, sys, time

here = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
how, hold = ["taskpolicy", "-b", "nice", "-n", "15"], True
if args[0] in ("--screen", "--measure"):
    how, hold = ["nice", "-n", "10"], args[0] == "--screen"
    args = args[1:]
label, command = args[0], args[1:]
one = dict.fromkeys(["GOMAXPROCS", "UV_THREADPOOL_SIZE", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"], "1")
SHELLS = ("zsh", "bash", "sh")


def table():
    rows = {}
    for line in subprocess.run(["ps", "-Ao", "pid=,ppid=,time=,rss=,comm="], capture_output=True, text=True).stdout.splitlines():
        pid, ppid, spent, rss, comm = line.split(None, 4)
        seconds = 0.0
        for part in spent.replace("-", ":").split(":"):
            seconds = seconds * 60 + float(part)
        rows[int(pid)] = (int(ppid), seconds, int(rss) / 1024, os.path.basename(comm).lstrip("-"))
    return rows


known = {}


def tree(rows, root):
    """The job and its descendants, plus any it started that have since lost their parent."""
    found = {pid for pid in known if pid in rows} | ({root} if root in rows else set())
    grew = True
    while grew:
        more = {pid for pid, row in rows.items() if row[0] in found and pid not in found}
        grew = bool(more)
        found |= more
    known.update(dict.fromkeys(found))
    return found


def send(pids, sig):
    for pid in pids:
        try:
            os.kill(pid, sig)
        except OSError:
            pass


job = subprocess.Popen(how + command, env={**os.environ, **one, "TURN": "1"})


def quit(*_):
    pids = tree(table(), job.pid)
    send(pids, signal.SIGCONT)
    send(pids, signal.SIGTERM)
    time.sleep(2)
    send(tree(table(), job.pid), signal.SIGKILL)
    sys.exit(143)


for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    signal.signal(sig, quit)

began = then = time.time()
before, total, peak, most = {}, 0.0, 0.0, 0.0
while job.poll() is None:
    time.sleep(0.5)
    rows = table()
    pids, now = tree(rows, job.pid), time.time()
    used = sum(max(0, rows[p][1] - before.get(p, 0)) for p in pids)
    before = {p: rows[p][1] for p in pids}
    total += used
    peak, most = max(peak, used / (now - then)), max(most, sum(rows[p][2] for p in pids))
    over = used - (now - then)
    then = now
    if hold and over > 0.05:
        # A shell that sees its child stop thinks the child has ended, so leave shells and their direct children running.
        still = [p for p in pids if rows[p][3] not in SHELLS and rows.get(rows[p][0], (0, 0, 0, ""))[3] not in SHELLS]
        send(still, signal.SIGSTOP)
        time.sleep(min(2, over))
        send(still, signal.SIGCONT)

took = time.time() - began
with open(os.path.join(here, "turn.log"), "a") as log:
    log.write(f"{time.strftime('%m-%d %H:%M:%S')}  {label}  exit {job.returncode}  {took:.0f}s  cpu avg {100 * total / took:.0f}% peak {100 * peak:.0f}%  mem peak {most:.0f} MB\n")
left = [p for p in tree(table(), job.pid) if p != job.pid]
if left:
    print("turn: closing", len(left), "process(es) this job left running", file=sys.stderr)
    send(left, signal.SIGTERM)
sys.exit(job.returncode if job.returncode >= 0 else 128 - job.returncode)
