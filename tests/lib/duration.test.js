import { formatDuration } from '../../src/lib/dates.js'
test.each([[0.25,'15m'],[0.75,'45m'],[1,'1h'],[1.25,'1h 15m'],[1.75,'1h 45m'],[2.5,'2h 30m'],[10,'10h']])('%s -> %s',(h,t)=>{ expect(formatDuration(h)).toBe(t) })
