"""Synthetic MHD-style CSV logs for TESTING the app only (not real measurements)."""
import math, random, pathlib
random.seed(7)
OUT = pathlib.Path(__file__).parent / 'testdata'; OUT.mkdir(exist_ok=True)

def torque_curve(rpm, peak):
    if rpm < 2000: return peak * 0.55
    if rpm < 3200: return peak * (0.55 + 0.45 * (rpm - 2000) / 1200)
    if rpm < 5300: return peak
    return peak * (1 - 0.28 * (rpm - 5300) / 1700)

def make(variant):
    hz = 12.0; dt = 1 / hz
    peak = {'base': 610, 'v1': 680}[variant]
    tgt_peak = {'base': 1.55, 'v1': 1.75}[variant]
    m, ratio, fd, r_w, eff = 1720 * 1.115, 2.143, 2.81, 0.323, 0.85
    rows = []; t = 0.0; v = 40 / 3.6  # m/s, 3rd gear
    rpm_of = lambda v: v / (2 * math.pi * r_w) * 60 * ratio * fd
    iat0 = {'base': 31, 'v1': 29}[variant]
    phase_cruise, phase_end = 4.0, None
    while True:
        rpm = rpm_of(v)
        wot = t >= phase_cruise and rpm < 6900 and phase_end is None
        if t >= phase_cruise and rpm >= 6900 and phase_end is None: phase_end = t
        lift = phase_end is not None
        if lift and t - phase_end > 2.0: break
        pedal = 100.0 if wot else (8 if lift else 18)
        if wot:
            tq = torque_curve(rpm, peak) * min(1, 0.6 + 0.4 * (t - phase_cruise) / 0.8)
        else:
            tq = 60 if not lift else -30
        F = tq * ratio * fd * eff / r_w - 0.5 * 1.2 * 0.6 * v * v - 0.013 * 1720 * 9.81
        v = max(5, v + F / m * dt)
        # boost
        spool = min(1, max(0, (rpm - 1800) / 1500)) if wot else 0
        if wot:
            tgt = tgt_peak if rpm < 5200 else tgt_peak - (rpm - 5200) / 1700 * 0.35
            act = tgt * spool + random.gauss(0, 0.015)
            if variant == 'v1' and rpm > 5900: act -= (rpm - 5900) / 1000 * 0.25  # undershoot at top end
            if variant == 'base' and 3300 < rpm < 3700: act += 0.12
            wg = min(100, 55 + 30 * (rpm / 6800) + (20 if variant == 'v1' and rpm > 5600 else 0)) + random.gauss(0, 1)
        else:
            tgt = -0.2; act = -0.35 + random.gauss(0, 0.01); wg = 5
        ign = (8 + (rpm - 2000) / 1000 * 1.6) if wot else 28
        corr = [0.0] * 6
        if variant == 'v1' and wot and 4600 < rpm < 5100: corr[3] = -random.choice([1.5, 2.25, 3.0]); corr[1] = -random.choice([0, 0.75])
        if variant == 'base' and wot and 5400 < rpm < 5600: corr[2] = -0.75
        lam_t = 0.82 if wot and rpm > 3000 else (0.88 if wot else 1.0)
        lam = lam_t + random.gauss(0, 0.004) + (0.045 if variant == 'v1' and rpm > 6300 and wot else 0)
        hp_t = 200 if wot else 60
        hp = hp_t - (max(0, rpm - 5600) / 1300 * (28 if variant == 'v1' else 6) if wot else 0) + random.gauss(0, 1.5)
        lp = 5.0 - (0.4 if wot else 0) + random.gauss(0, 0.05)
        iat = iat0 + (t - phase_cruise) * 1.1 if t > phase_cruise else iat0
        load = (tq / peak) * 150 + random.gauss(0, 1)
        airm = max(20, (tq / peak) * rpm * 0.16 * (1.08 if variant == 'v1' else 1))
        thr = 100 if wot else (5 if lift else 14)
        if variant == 'base' and wot and 3400 < rpm < 3550: thr = 72
        rows.append(dict(t=t, rpm=rpm, gear=3, spd=v * 3.6, ped=pedal, thr=thr, load=load, lreq=load + (3 if wot else 0),
                         b=act, bt=tgt, wg=wg, air=airm, tq=max(0, tq), ign=ign - (0 if not any(corr) else 1), corr=corr,
                         lam=lam, lamt=lam_t, hp=hp, hpt=hp_t, lp=lp, iat=iat, clt=92, oil=104, amb=1.008))
        t += dt * (1 + random.uniform(-0.03, 0.03))
    return rows

def write_mhd_comma(rows, path):
    # MHD-like: psi, °F, AFR, kg/h ; comma separated, dot decimal
    hdr = ['Time[s]', 'RPM[1/min]', 'Gear[-]', 'Vehicle Speed[km/h]', 'Accel. Pedal[%]', 'Throttle Position[%]', 'Load act. (Rel.)[%]', 'Load (Requested)[%]',
           'Boost (Pre-Throttle)[psi]', 'Boost (Target)[psi]', 'WGDC (After PID)[%]', 'Air mass[kg/h]', 'Torque (Calculated)[Nm]', 'Ignition Timing[-]'] + \
          [f'Cyl{i} Timing Cor[-]' for i in range(1, 7)] + ['Lambda Bank 1[AFR]', 'Lambda Target[-]', 'Fuel Pressure (High)[psi]', 'Fuel Pressure Target (High)[psi]',
          'Fuel Pressure (Low)[psi]', 'IAT[F]', 'Coolant Temp[F]', 'Oil Temp[F]', 'Ambient Pressure[psi]']
    F = lambda c: c * 9 / 5 + 32
    with open(path, 'w', newline='') as f:
        f.write(','.join(hdr) + '\n')
        for r in rows:
            vals = [r['t'], round(r['rpm']), r['gear'], round(r['spd'], 1), r['ped'], r['thr'], r['load'], r['lreq'], r['b'] * 14.5038, r['bt'] * 14.5038, r['wg'], r['air'], r['tq'], r['ign']] + \
                   r['corr'] + [r['lam'] * 14.7, r['lamt'], r['hp'] * 14.5038, r['hpt'] * 14.5038, r['lp'] * 14.5038, F(r['iat']), F(r['clt']), F(r['oil']), r['amb'] * 14.5038]
            f.write(','.join(f'{x:.3f}' if isinstance(x, float) else str(x) for x in vals) + '\n')

def write_semicolon(rows, path):
    # European export: semicolon, decimal comma, hPa absolute boost, °C, lambda, MPa rail, no gear column
    hdr = ['Tijd [s]', 'Engine speed [rpm]', 'Vehicle speed [km/h]', 'Accelerator pedal position [%]', 'Throttle angle [%]', 'Boost pressure [hPa]', 'Boost pressure target [hPa]',
           'Wastegate duty cycle [%]', 'Air mass [g/s]', 'Calculated torque [Nm]'] + [f'Timing Cyl. {i} [°]' for i in range(1, 7)] + \
          [f'Timing Cor Cyl. {i} [°]' for i in range(1, 7)] + ['Lambda actual [-]', 'Lambda target [-]', 'Rail pressure [MPa]', 'LPFP [bar]', 'Intake air temp [°C]', 'Ambient pressure [hPa]', 'Ambient temperature [°C]']
    with open(path, 'w', newline='') as f:
        f.write('MHD Flasher log export;Firmware 2.x\n\n')
        f.write(';'.join(hdr) + '\n')
        for r in rows:
            amb = r['amb'] * 1000
            vals = [r['t'], r['rpm'], round(r['spd']), r['ped'], r['thr'], r['b'] * 1000 + amb, r['bt'] * 1000 + amb, r['wg'], r['air'] / 3.6, r['tq']] + \
                   [r['ign'] + c for c in r['corr']] + r['corr'] + [r['lam'], r['lamt'], r['hp'] / 10, r['lp'], r['iat'], amb, 14.0]
            f.write(';'.join((f'{x:.3f}' if isinstance(x, float) else str(x)).replace('.', ',') for x in vals) + '\n')

b = make('base'); v1 = make('v1')
write_mhd_comma(b, OUT / 'TEST_SYNTHETIC_base_2026-11-20 14-05-10.csv')
write_mhd_comma(v1, OUT / 'TEST_SYNTHETIC_v1_2026-11-28 15-22-40.csv')
write_semicolon(v1, OUT / 'TEST_SYNTHETIC_v2_semicolon.csv')
(OUT / 'not_a_log.csv').write_text('hello,world\nfoo,bar\n')
print(len(b), len(v1))
