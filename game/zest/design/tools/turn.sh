#!/bin/zsh
# Two queues on this Mac, one heavy job at a time in each. Every build, browser, Blender or test run for Zest Coast goes through here.
#   turn.sh <label> <command...>            bakes, simulations and anything else that draws nothing: background priority, held near one core
#   turn.sh --screen <label> <command...>   for browser jobs that draw: low priority, without the background throttle
#   turn.sh --measure <label> <command...>  tests and speed measurements: never paused
#   turn.sh --ship <label> <command...>     only for whoever is merging to main: as --measure, and next in line
# The last three share a queue, so nothing else is drawing while something is measured. A bake can take ten minutes and has a queue of its own.
# Except when measuring, a job using more than one core is paused in short breaths to hold it near one.
# Each job's length, CPU and memory go to turn.log. Processes a job leaves behind are closed.
here=${0:A:h}
case $1 in
  --ship) shift; exec lockf -k $here/ship.lock lockf -k $here/screen.lock python3 $here/turn.py --measure "$@" ;;
  --screen|--measure)
    # Wait behind any ship first. lockf serves in no order, so nobody else may be at the lock while one waits.
    lockf -k $here/ship.lock true
    exec lockf -k $here/screen.lock python3 $here/turn.py "$@" ;;
  *) exec lockf -k $here/turn.lock python3 $here/turn.py "$@" ;;
esac
