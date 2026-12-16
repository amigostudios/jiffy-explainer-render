# pace.py : sets the timeline of a video from its lines and explicit pauses, and audits it.
# Reads beats.json (per video) and script.json, writes cue and phrase times back into script.json, prints the pacing map.
# Without a voice take, line lengths come from a speech rate. With one (script.json "take": name of voice/<name>.json,
# made by voice.py), line lengths and word times come from the take; the planned pauses and holds stay.
# Two groups of pauses are then fitted so the picture still lands on its word: the stop on "stops." and the calm ring on "calmed".
import json, re, sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
B = json.load(open(HERE + '/beats.json')); S = json.load(open(HERE + '/script.json')); X = S['cue']; R = B['rate']
TAKE = json.load(open(f"{ROOT}/voice/{S['take']}.json")) if S.get('take') and os.path.exists(f"{ROOT}/voice/{S['take']}.json") else None
SIM = json.load(open(HERE + '/sim.json')) if os.path.exists(HERE + '/sim.json') else {'firstStop': 14.6}
U = (lambda uid: TAKE['units'][uid]) if TAKE else (lambda uid: None)
nw = lambda t: len(re.sub(r'[*]', '', t).split())
def phrase(b, t):
    u = U(b['id'])
    if u: dur = u['dur']; n = u['n']; times = [round(t + w, 3) for w in u['words']]
    else:
        spoken = b.get('speak', b['say']); n = nw(spoken); stops = len(re.findall(r'[.?!:]\s', re.sub(r'[*]', '', b['say'])))    # sentence breaks inside the phrase
        dur = n / R + b.get('inner', 0) * stops
        words = re.sub(r'[*]', '', b['say']).split(); wt = [len(w.strip('.,:?')) + 2 for w in words]; tot = sum(wt); acc = 0; times = []
        for i, w in enumerate(words): times.append(round(t + dur * acc / tot, 3)); acc += wt[i]
    return dict(a=round(t, 2), b=round(t + dur, 2), text=b['say'], wt=times), dur, n

def build(pause):
    # the opening: the typed question is spoken over the typing; Enter waits for the voice to finish
    ask = U('ask'); S['ask'] = dict(a=0.05, b=round(0.05 + (ask['dur'] if ask else 1.45), 2), text=S['question'])
    X['type0'], X['type1'] = -0.25, 1.05; X['enter'] = round(max(1.55, S['ask']['b'] + .35), 2); X['land'] = round(X['enter'] + 1.45, 2)      # a breath after the question before the press
    t = X['land'] + 0.6; P = {}; rows = []                         # the landing settles before the first line
    for b in B['beats']:
        if b['id'] == 'p3': X['rewind'] = round(t, 2); t += S.get('rewindDur', .9) * .5        # the line starts halfway through the rewind
        if b['id'] == 'p11': X['wave'] = round(t, 2)
        if b['id'] == 'p14': X['unroll'] = round(t, 2); t += 0.2
        if b['id'] == 'p18': X['reroll'] = round(t, 2); t += 1.4; X['fix'] = round(t, 2)
        p, dur, n = phrase(b, t); P[b['id']] = p; ps = pause[b['id']]
        p['hold'] = round(min(.45, max(.08, ps - .14)), 2) if ps > 0 else 0.0                  # how long the caption lingers after the last word
        rows.append((b['id'], p['a'], p['b'], n, dur, ps, 'hold' if 'hold' in b else '', b['say']))
        t += dur + ps
    return P, rows, t

pause = {}
for b in B['beats']:
    u = U(b['id']); pause[b['id']] = 0.0 if (u and u['joined_next']) else b.get('hold', b.get('gap', 0.3))    # lines the voice runs together stay together
P, rows, t = build(pause); word = lambda pid, i: P[pid]['wt'][i]; notes = []
if TAKE:
    # 1. the stop: the readout must reach 0 mph as "stops." is said. Fit the three pauses inside the cascade, and the playback speed if they cannot stretch that far.
    have = word('p10', -1) + .25 - word('p7', 2); g = ['p7', 'p8', 'p9']; gs = sum(pause[k] for k in g)
    for sp in (2, 1.75, 2.5, 1.5, 3):
        need = (SIM['firstStop'] - 4) / sp; new = gs + (need - have)
        if .45 <= new <= 2.4:
            for k in g: pause[k] = round(pause[k] * new / gs, 3)
            S['speed']['tap'] = S['speed']['steady'] = sp; notes.append('cascade: playback %sx, pauses after p7-p9 set to %s so the stop lands on "stops."' % (sp, [pause[k] for k in g])); break
    else: notes.append('cascade: could not fit the stop to "stops." (speech between "taps" and "stops." is %.2f s)' % have)
    P, rows, t = build(pause)
    # 2. the calm ring: "wave gone" must land on "calmed". Pick the whole-number playback speed that needs the smallest change, then fit the pauses.
    if SIM.get('calmAfter'):
        g = [k for k in ('p18', 'p19', 'p20') if pause[k] > 0]; gs = sum(pause[k] for k in g); have = P['p21']['a'] + .08 - P['p18']['a']; best = None
        for n in (7, 6, 8, 5, 9, 4, 10):
            new = gs + (SIM['calmAfter'] / n - have)
            if .25 <= new <= 2.6 and (best is None or abs(new - gs) < abs(best[1] - gs)): best = (n, new)
        if best:
            for k in g: pause[k] = round(pause[k] * best[1] / gs, 3)
            S['speed']['fix'] = best[0]; notes.append('fix: playback %sx, pauses after %s set to %s so the calm ring lands on "calmed"' % (best[0], g, [pause[k] for k in g]))
        else: notes.append('fix: could not fit the calm ring to "calmed"')
        P, rows, t = build(pause)
word = lambda pid, i: P[pid]['wt'][i]
X['no1'] = round(P['p1']['a'] + .05, 2); X['no2'] = round(word('p1', 2) - .05, 2); X['head'] = round(P['p2']['a'] + .1, 2)
X['count'] = round(P['p4']['a'] + .1, 2); S['countDur'] = 1.3; X['steady'] = round(word('p5', 2), 2)
X['tap'] = round(word('p7', 2) - .4 / S['speed']['tap'], 2)                                   # the brake tap lands on the word "taps"
X.pop('caught', None); X['free'] = round(word('p17', 2), 2)                # the front of the jam frees the car tagged "you" as "Just a wave." begins
X['wave2'] = P['p13']['a']; X['mph'] = round(P['p15']['a'] + .1, 2); X['you'] = round(P['p15']['b'] - .45, 2); X['gone'] = round(P['p16']['a'] + .05, 2)
X['out'] = round(t, 2); X['lowEnd'] = round(P['p12']['a'] - .1, 2)                 # the speed readout stays through "Now watch."
# CTA: ring closes (1.0), question clears (.25 + .45), examples, then the end frame holds long enough to read the free line
d1 = X['out'] + 1.6; ex_end = d1 + .15 + len(S.get('examples', [])) * S.get('exampleDur', 1.35); free_on = d1 + .6; need_free = 1.2 + .3 * nw(S.get('ctaLine', ''))
cta_t = d1 - .1; cta = []
for i, line in enumerate(B['cta']):
    u = U('c%d' % (i + 1)); d = u['dur'] if u else nw(line) / R; cta.append((round(cta_t, 2), round(cta_t + d, 2), line)); cta_t += d + (0 if (u and u['joined_next']) else .4)
S['t'] = round(max(ex_end + 2.2, free_on + need_free + .3, cta[-1][1] + 1.0), 2)
S['phrases'] = [P[b['id']] for b in B['beats']]; S['ctaVoice'] = [dict(a=a, b=b_, text=x) for a, b_, x in cta]
# the sim's clock: where the simulation is when the fix starts (sim.py needs it)
tOn = 3.6 + (X['wave'] - X['tap']) * S['speed']['tap'] + (X['fix'] - X['wave']) * S['speed']['wave']
json.dump(S, open(HERE + '/script.json', 'w'), indent=1); open(HERE + '/ton.txt', 'w').write(str(round(tOn, 3)))
# ---- report ----
sp = sum(r[4] for r in rows); wd = sum(r[3] for r in rows); pa = sum(r[5] for r in rows)
print('PACING MAP  ' + ('from the take "%s"' % S['take'] if TAKE else 'rate %.1f words/s inside a phrase' % R))
print('%-4s %6s %6s %3s %5s %5s  %s' % ('beat', 'start', 'end', 'w', 'speak', 'after', 'line'))
for r in rows: print('%-4s %6.2f %6.2f %3d %5.2f %5.2f%s %s' % (r[0], r[1], r[2], r[3], r[4], r[5], '*' if r[6] else ' ', r[7]))
print('lesson: %d spoken words, %.1f s of speech (%.2f words/s), %.1f s of pauses and holds (* = hold) -> %.0f words a minute overall' % (wd, sp, wd / sp, pa, wd / (sp + pa) * 60))
for n_ in notes: print('fit:', n_)
print('cues:', {k: X[k] for k in ['enter', 'land', 'no1', 'no2', 'head', 'rewind', 'count', 'steady', 'tap', 'wave', 'wave2', 'unroll', 'mph', 'you', 'gone', 'reroll', 'fix', 'out']})
print('CTA voice:', cta, '| total length %.1f s | sim time at fix %.1f | speeds %s' % (S['t'], tOn, S['speed']))
# reading-time audit: every label must be up for 1.2 s plus 0.3 s a word (the commercial brief's rule, with a reading rate of 200 words a minute)
RW = S.get('rewindDur', .9)
first_stop = X['tap'] + (SIM['firstStop'] - 3.6) / S['speed']['tap']        # when the readout reaches 0 mph
labels = [('front of the jam / Nothing there.', 5, X['head'], X['rewind'] - .3), ('22 cars (count finished)', 2, X['count'] + S['countDur'], X['tap'] - .5), ('19 mph', 2, X['steady'], X['tap'] - .5), ('you', 1, X['you'], X['reroll'] - .3),
          ('lowest speed readout', 3, X['tap'] + .25, X['lowEnd']), ('0 mph / stopped', 3, first_stop, X['lowEnd']), ('Cars forward', 2, X['lowEnd'], X['unroll'] - .35), ('Jam backward', 2, X['wave2'], X['unroll'] - .35),
          ('The jam rolls back', 4, X['unroll'] + 1.2, X['reroll'] - .3), ('about 10 mph', 3, X['mph'], X['reroll'] - .3), ('Started it / long gone', 4, X['gone'], X['reroll'] - .3),
          ('One smooth car / soaking up the wave', 7, X['fix'] + .2, X['out'] - .4), ('Now ask yours.', 3, d1 - .12, S['t']), ('jiffylearning.com', 1, d1 + .45, S['t']), (S.get('ctaLine', ''), nw(S.get('ctaLine', '')), free_on, S['t'])]
print('READING-TIME AUDIT (needs 1.2 s + 0.3 s a word)')
bad = 0
for nm, n, a, b_ in labels:
    need = 1.2 + .3 * n; have = b_ - a; ok = have >= need - .05; bad += (not ok); print('  %-40s on %5.2f-%5.2f  have %4.1f s  need %3.1f s  %s' % (nm[:40], a, b_, have, need, 'ok' if ok else 'TOO SHORT'))
for p in S['phrases']:
    n = nw(p['text']); have = p['b'] + p.get('hold', .25) - (p['a'] - .12); need = max(1.0, len(p['text'].replace('*', '')) / 20) if TAKE else .3 + .3 * n    # with a voice: the subtitle rule, 20 characters a second at most
    if have < need - .07 and p.get('hold', .25) > 0: bad += 1; print('  caption too short:', p['text'], round(have, 2), round(need, 2))
print('audit:', 'all labels and captions pass' if not bad else '%d too short' % bad)
stop_word = P['p10']['wt'][-1]; print('first stop lands at %.2f s; the word "stops." is spoken from %.2f s (%+.2f s)' % (first_stop, stop_word, first_stop - stop_word))
if 'A' in SIM:
    SPD = S['speed']; ts = lambda t: 3.6 + (X['wave'] - X['tap']) * SPD['tap'] + (t - X['wave']) * SPD['wave']; film = lambda s_: X['wave'] + (s_ - ts(X['wave'])) / SPD['wave']
    A = SIM['A']; dt = SIM['dt']; N = SIM['N']; best = None
    for k in range(N):
        on = None; t_ = X['unroll'] - 6
        while t_ < X['reroll'] + 2:
            v = A[int(min(len(A) - 1, max(0, ts(t_) / dt)))]['v'][k]
            if v < 1.0 and on is None: on = t_
            if v >= 1.0 and on is not None:
                if t_ - on > 2 and (best is None or abs(t_ - X['free']) < abs(best[1] - X['free'])): best = (k, t_, on)
                on = None
            t_ += 1 / 30
    if best: print('"you" is car %d: stops at %.2f s, the front of the jam frees it at %.2f s; "Just a wave." is spoken from %.2f s; the highway is on screen %.2f to %.2f s' % (best[0], best[2], best[1], X['free'], X['unroll'] + 1.5, X['reroll']))
    if 'jamGone' in SIM: print('fix: last stopped car gone at %.2f s, ring calm at %.2f s; "calmed" is spoken from %.2f s; gap of 30 m open at %.2f s, "Leave a gap." is spoken %.2f to %.2f s' % (X['fix'] + SIM['jamGone'] / SPD['fix'], X['fix'] + SIM['calmAfter'] / SPD['fix'], P['p21']['a'], X['fix'] + SIM['gap30'] / SPD['fix'], P['p18']['wt'][2], P['p18']['b']))
