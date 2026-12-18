#!/bin/sh
# Coverage report for the lcov file `npm run test:coverage` writes
# (coverage/lcov.info, vitest's v8 provider; checks.yml's coverage step).
#
#   coverage-summary.sh <lcov.info>          markdown, for the run page and the PR comment
#   coverage-summary.sh <lcov.info> notice   one `::notice` workflow command
#
# The notice puts the totals on the PR's Checks page; the markdown renders on
# the run page and, via checks.yml's coverage-comment job, as a PR comment. Both
# come from the same totals below.
#
# Lines count every file under src/ (vite.config.ts `coverage.include`), so a
# module no test imports counts as 0%, not as missing. Branches and functions
# count only files some test reaches: v8 reports one placeholder function and
# branch, marked hit, for every file it never loaded, which would inflate them.
set -eu
lcov="$1"
mode="${2:-summary}"

totals() {
  awk -F: -v mode="$mode" '
    /^SF:/  { files++; rlh = 0; rbf = rbh = rff = rfh = 0 }
    /^LF:/  { lf += $2 } /^LH:/  { lh += $2; rlh = $2 }
    /^BRF:/ { rbf = $2 } /^BRH:/ { rbh = $2 }
    /^FNF:/ { rff = $2 } /^FNH:/ { rfh = $2 }
    /^end_of_record/ { if (rlh) { bf += rbf; bh += rbh; ff += rff; fh += rfh } }
    function pct(hit, found) { return found ? sprintf("%.2f%%", 100 * hit / found) : "n/a" }
    END {
      if (mode == "notice") {
        printf "::notice title=Coverage::%s of lines across %d source files; in tested files, %s of branches and %s of functions\n", pct(lh, lf), files, pct(bh, bf), pct(fh, ff)
        exit
      }
      print "### Test coverage"
      print ""
      print "| | covered | total | % |"
      print "|---|---:|---:|---:|"
      printf "| lines | %d | %d | %s |\n", lh, lf, pct(lh, lf)
      printf "| branches (tested files) | %d | %d | %s |\n", bh, bf, pct(bh, bf)
      printf "| functions (tested files) | %d | %d | %s |\n", fh, ff, pct(fh, ff)
      print ""
      printf "%d source files under src/. For lines, a file no test imports counts as 0%%.\n", files
    }
  ' "$lcov"
}

totals
[ "$mode" = notice ] && exit 0

# Untested files are counted, not listed: there are too many of them to show,
# so the table ranks only files some test reaches.
echo ""
awk -F: '
  /^SF:/ { lf = 0; lh = 0 }
  /^LF:/ { lf = $2 } /^LH:/ { lh = $2 }
  /^end_of_record/ { if (lf && !lh) n++ }
  END { printf "%d of them have no test at all.\n", n }
' "$lcov"
echo ""
echo "<details><summary>Least-covered tested files (lines)</summary>"
echo ""
echo "| % lines | file |"
echo "|---:|---|"
awk -F: '
  /^SF:/ { file = $2; lf = 0; lh = 0 }
  /^LF:/ { lf = $2 } /^LH:/ { lh = $2 }
  /^end_of_record/ { if (lh) printf "| %.1f | `%s` |\n", 100 * lh / lf, file }
' "$lcov" | sort -t'|' -k2,2n | head -15
echo ""
echo "</details>"
