# sim.py <out.json> [T_ON] -> ring-road traffic for the phantom-jam explainer (an illustrative model, not a fit to data).
# Model: Intelligent Driver Model (Treiber, Hennecke, Helbing 2000) with a driver reaction delay: every driver acts on
# the gap and speeds as they were TAU seconds ago. That delay is the textbook reason a slowdown grows from car to car.
# Ring: 22 cars on 230 m, uniform flow at 30 km/h (18.6 mph), the Sugiyama et al. 2008 setup.
# Run A: car 0 taps the brakes at t = 4 s (18.6 -> about 15 mph). Each car behind brakes harder than the one in front,
#        the 15th car back stops about 11 s later, and the jam then drifts backward round the ring.
# Run B: starts from run A at T_ON with the jam running; car SMOOTH switches to an attentive, steady, big-gap style
#        (no delay, long time gap, gentle, capped speed), the idea tested by Stern et al. 2018 -> the wave dies out.
#        The smooth car is the one at the front of the jam at T_ON: it eases away instead of racing off, and leaves a gap.
import json, math, sys, numpy as np
N, L, CAR = 22, 230.0, 4.5
h0 = L / N; veq = 30 / 3.6; v0 = 16.7; s0 = 1.5; a0 = 2.0; b0 = 2.5; TAU = 0.32
T = ((h0 - CAR) * math.sqrt(1 - (veq / v0) ** 4) - s0) / veq     # time gap that makes 30 km/h the uniform state
TAP_DEC, TAP_LEN = 1.5, 1.2                                       # the tap: 1.5 m/s2 for 1.2 s
SMOOTH, PS = 5, (3.0, 0.6, 1.5, 5.0)                             # car index (set below); (time gap s, accel, decel, speed cap m/s)
DT, SAMPLE, TA, TB = 0.02, 0.1, 200.0, 160.0
T_ON = float(sys.argv[2]) if len(sys.argv) > 2 else 60.0         # sim time the film has reached when the fix starts
ND = int(round(TAU / DT))

def step(x, v, hist, t, smooth, tap):
    lead = np.roll(x, 1); lead[0] += L; vl = np.roll(v, 1)       # car i follows car i-1; car 0 follows car 21
    s = lead - x - CAR; dv = v - vl
    hist.append((s.copy(), v.copy(), dv.copy()))
    if len(hist) > ND + 1: hist.pop(0)
    sd, vd, dvd = hist[0]                                        # what each driver saw TAU ago
    ss = s0 + np.maximum(0, vd * T + vd * dvd / (2 * math.sqrt(a0 * b0)))
    a = np.maximum(a0 * (1 - (vd / v0) ** 4 - (ss / np.maximum(sd, 0.05)) ** 2), -8)
    if smooth:                                                   # the smooth car sees the present, keeps a long gap, never rushes
        i = SMOOTH; Ts, as_, bs, vs = PS; ssi = s0 + max(0, v[i] * Ts + v[i] * dv[i] / (2 * math.sqrt(as_ * bs)))
        a[i] = max(as_ * (1 - (v[i] / vs) ** 4 - (ssi / max(s[i], 0.05)) ** 2), -8)
    if tap and 4 <= t < 4 + TAP_LEN: a[0] = min(a[0], -TAP_DEC)
    v2 = np.maximum(0, v + a * DT)
    return x + v2 * DT, v2, a, s

def run(x, v, hist, dur, smooth, tap, keep=None):
    out = []; mg = 9; n = int(round(dur / DT)); ev = int(round(SAMPLE / DT)); state = None
    for i in range(n + 1):
        t = i * DT
        if keep is not None and abs(t - keep) < DT / 2: state = (x.copy(), v.copy(), list(hist))
        x, v, a, s = step(x, v, hist, t, smooth, tap); mg = min(mg, s.min())
        if i % ev == 0: out.append({'x': [round(float(q), 3) for q in x], 'v': [round(float(q), 3) for q in v], 'a': [round(float(q), 3) for q in a]})
    return out, mg, state

x = (np.arange(N) * h0)[::-1].copy(); v = np.full(N, veq)
A, mgA, st = run(x, v, [], TA, False, True, keep=T_ON)
# the smooth car is a car at the front of the jam when the fix starts: instead of racing off, it eases away and leaves a gap.
# Which of the first three cars, and how gently it drives, is chosen for the cleanest result (the jam gone soonest and for good),
# so the picture does not depend on exactly when the fix starts.
vt = st[1]; head = next((k for k in range(N) if vt[k] < 1.0 and vt[(k - 1) % N] >= 1.0), 5); best = None
for off in (0, 1, 2):
    for ps in ((3.0, 0.6, 1.5, 5.0), (4.0, 0.8, 1.5, 5.0), (3.0, 0.8, 1.5, 4.5)):
        cand = (head + off) % N
        if cand == 0: continue                                      # never the car that tapped
        SMOOTH, PS = cand, ps; Bc, mgc, _ = run(st[0].copy(), st[1].copy(), list(st[2]), TB, True, False)
        vb = np.array([f['v'] for f in Bc]); stp = np.nonzero((vb < 0.5).sum(1) > 0)[0]; gone = (stp.max() + 1) * SAMPLE if len(stp) else 0.0; wv = np.nonzero(vb.max(1) - vb.min(1) > 3.2)[0]; calm_ = (wv.max() + 1) * SAMPLE if len(wv) else 0.0
        key = (0 if gone <= 30 else 1, calm_ if gone <= 30 else gone, gone)        # first: no late second jam; then: calm soonest
        if best is None or key < best[0]: best = (key, cand, ps, Bc, mgc)
(_, SMOOTH, PS, B, mgB) = best
VA = np.array([f['v'] for f in A]); XA = np.array([f['x'] for f in A]); tA = np.arange(len(A)) * SAMPLE
first_stop = float(tA[np.argmax(VA.min(1) < 0.3)])
low = np.minimum.accumulate(np.where(tA[:, None] >= 4, VA, 99).min(1))
# backward speed of the jam's tail: follow the last stopped car's position round the ring, 5 to 40 s after the first stop
def tail_pos(i):
    vv = VA[i]
    for k in range(N):
        if vv[k] < 1.0 and vv[(k + 1) % N] >= 1.0: return XA[i][k] % L
    return None
ii = [i for i in range(int((first_stop + 5) / SAMPLE), int((first_stop + 40) / SAMPLE), 5) if tail_pos(i) is not None]
pp = np.array([tail_pos(i) for i in ii]); un = np.concatenate([[0], np.cumsum((np.diff(pp) + L / 2) % L - L / 2)])
wave = float(np.polyfit(tA[ii], un, 1)[0]) if len(ii) > 5 else None
# the cascade, car by car behind the one that tapped, as the first wave passes: lowest speed and hardest braking of each
AA = np.array([f['a'] for f in A]); stop_car = int(np.argmin(VA[int(first_stop / SAMPLE)])); dips = [float(VA[int(4 / SAMPLE):int(6 / SAMPLE), 0].min())]; decs = [TAP_DEC]; tp = 4 + TAP_LEN
for k in range(1, stop_car + 1):
    i0 = int(tp / SAMPLE); seg = VA[i0:i0 + 60, k]; j = 1
    if seg.min() < 0.3: j = int(np.argmax(seg < 0.3))
    else:
        while j < len(seg) - 1 and not (seg[j] <= seg[j - 1] and seg[j] <= seg[j + 1] and seg[j] < veq - .2): j += 1
    dips.append(float(seg[j])); decs.append(float(-AA[i0:i0 + j + 1, k].min())); tp = (i0 + j) * SAMPLE
VB = np.array([f['v'] for f in B]); XB = np.array([f['x'] for f in B]); spread = VB.max(1) - VB.min(1); nstop = (VB < 0.5).sum(1)
calm = float((np.nonzero(spread > 3.2)[0].max() + 1) * SAMPLE)       # the last moment speeds round the ring differ by more than 3.2 m/s (7 mph)
jam_gone = float((np.nonzero(nstop > 0)[0].max() + 1) * SAMPLE)      # the last moment any car is stopped
gapB = (XB[:, (SMOOTH - 1) % N] - XB[:, SMOOTH]) % L - CAR; gap30 = float(np.argmax(gapB > 30) * SAMPLE)
print('time gap %.3f s, reaction delay %.2f s | tap 18.6 -> %.1f mph | first stop %.1f s after the tap | min bumper gap A %.2f m, B %.2f m' % (T, TAU, (veq - TAP_DEC * TAP_LEN) * 2.23694, first_stop - 4, mgA, mgB))
print('lowest speed so far, each second after the tap (mph):', [int(round(low[int((4 + s_) / SAMPLE)] * 2.23694)) for s_ in range(1, int(first_stop - 4) + 3)])
print('stopped cars 40 s after the first stop: %d | the back of the jam moves at %.2f m/s = %.1f mph = %.1f km/h (negative = backward)' % ((VA[int((first_stop + 40) / SAMPLE)] < 0.5).sum(), wave, wave * 2.23694, wave * 3.6))
print('first to stop: car %d behind the tap | lowest speed of each car in turn (mph):' % stop_car, [round(d * 2.23694, 1) for d in dips])
print('hardest braking of each car in turn (m/s2):', [round(d, 2) for d in decs], '| each harder than the last:', all(decs[i + 1] >= decs[i] for i in range(len(decs) - 1)))
print('fix from T_ON=%.1f: smooth car %d | stopped cars every 3 s:' % (T_ON, SMOOTH), [int(nstop[int(s_ / SAMPLE)]) for s_ in range(0, 60, 3)], '| last stop at %.1f s, calm at %.1f s, its gap passes 30 m at %.1f s | mean speed at the end %.1f mph' % (jam_gone, calm, gap30, VB[-1].mean() * 2.23694))
json.dump({'N': N, 'L': L, 'car': CAR, 'veq': veq, 'dt': SAMPLE, 'tOn': T_ON, 'smooth': SMOOTH, 'firstStop': round(first_stop, 2), 'calmAfter': calm, 'jamGone': jam_gone, 'gap30': gap30, 'tailSpeed': round(wave, 2), 'stopCar': stop_car, 'dips': [round(d, 2) for d in dips], 'decs': [round(d, 2) for d in decs], 'A': A, 'B': B},
          open(sys.argv[1] if len(sys.argv) > 1 else 'sim.json', 'w'), separators=(',', ':'))
