"""Render the original 16-bar Mahjong Kakis instrumental loop using NumPy, SciPy and ffmpeg."""
from pathlib import Path
from subprocess import run
import numpy as np
from scipy.signal import butter, sosfilt, lfilter

RATE, BPM = 32000, 136
beat = 60 / BPM
length = round(64 * beat * RATE)
mix = np.zeros((length, 2))
rng = np.random.default_rng(76)

def add(signal, when, gain=1, pan=0):
    pos = (round(when * RATE) + np.arange(len(signal))) % length
    np.add.at(mix[:, 0], pos, signal * gain * np.sqrt((1-pan)/2))
    np.add.at(mix[:, 1], pos, signal * gain * np.sqrt((1+pan)/2))

def pluck(note, duration, brightness=.7):
    f = 440 * 2 ** ((note - 69)/12)
    t = np.arange(round(duration*RATE))/RATE
    signal = np.zeros_like(t)
    for h in range(1, min(16, int(RATE/(2*f)))):
        signal += (np.sin(h*np.pi*.21)/h**1.15) * np.sin(2*np.pi*f*h*(1+h*h*.00004)*t) * np.exp(-t*(3+h*(1.6-brightness)))
    pick = rng.normal(0,.075,len(t)) * np.exp(-t*160)
    return (signal+pick) * np.minimum(t*600,1) * np.minimum((duration-t)*70,1)

def drum(kind):
    t=np.arange(round(.7*RATE))/RATE
    if kind=='low':
        return np.sin(2*np.pi*(53*t+2.8*(1-np.exp(-t*34))))*np.exp(-t*8)+.22*np.sin(2*np.pi*112*t)*np.exp(-t*13)
    if kind=='rim':
        return (np.sin(2*np.pi*660*t)+.8*np.sin(2*np.pi*1080*t))*np.exp(-t*65)
    return sosfilt(butter(2,3400,fs=RATE,btype='highpass',output='sos'),rng.normal(0,1,len(t)))*np.exp(-t*58)

leads=[
 [74,None,77,79,81,None,79,77], [74,72,None,69,72,None,74,None],
 [77,None,79,81,84,81,79,None], [77,74,None,72,69,None,72,74],
 [81,None,84,86,None,84,81,79], [77,79,81,None,79,77,74,None],
 [72,None,74,77,79,77,74,72], [69,None,72,None,74,None,None,None]]
roots=[50,48,46,48,50,53,48,45]
for bar in range(16):
    start=bar*4*beat
    root=roots[bar%8]
    for step in range(8):
        when=start+step*beat/2
        note=leads[bar%8][step]
        if note:
            if bar>=8 and step in (2,6): note+=12
            phrase=pluck(note,.54)
            add(phrase,when,.24 if step%2 else .34,-.25)
            add(phrase,when+beat*.375,.054,.58)
        bassnote=root+(7 if step in (3,6) else 12 if step==5 else 0)
        add(pluck(bassnote,.42,.3),when,.22 if step%2 else .29,.2)
        if step%2==0: add(drum('low'),when,.46 if step==0 else .22,0)
        if step in (2,5,6): add(drum('rim'),when,.17 if step==6 else .105,.42)
        if bar>=4 or step%2: add(drum('hat'),when,.08,-.45)
        if bar in (3,7,11,15) and step>=6:
            add(drum('rim'),when+beat/4,.11,-.4)
            add(pluck(root+24,.24),when+beat/4,.12,-.4)
    # Low sustained bowed fifths give the fast plucked motif a little suspense.
    t=np.arange(round(4*beat*RATE))/RATE
    for interval in (0,7):
        freq=440*2**((root+interval+12-69)/12)
        env=np.sin(np.pi*np.arange(len(t))/len(t))**1.2
        add(env*(np.sin(2*np.pi*freq*t+.035*np.sin(2*np.pi*4.8*t))+.16*np.sin(4*np.pi*freq*t)),start,.059,.55)
mix=np.tanh(mix*1.2)
mix*=.89/np.max(np.abs(mix))
out=Path(__file__).resolve().parents[1]/'public'/'table-music.mp3'
run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(RATE),'-ac','2','-i','-','-codec:a','libmp3lame','-b:a','96k',str(out)],input=mix.astype('<f4').tobytes(),check=True)
