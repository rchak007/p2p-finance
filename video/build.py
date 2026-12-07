"""Build the P2P Finance demo video (1920x1080, under 3 minutes).

Pictures: the live testnet screenshots in docs/images/testing, framed with a headline and a
caption. Voice: Piper TTS (offline, local). Music: a generated ambient pad (no licensing
questions), ducked under the voice.

Usage (from the repo root):
    PIPER_PY=<venv>/bin/python PIPER_VOICE=<voices>/en_US-ryan-high.onnx python video/build.py
Writes video/out/p2p-finance-demo.mp4 (video/out is git-ignored).

Needs: ffmpeg, Pillow, and a Python environment with piper-tts.
"""
import os
import subprocess
import sys
import wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "docs/images/testing"
OUT = ROOT / "video/out"
WORK = OUT / "work"
PIPER_PY = os.environ.get("PIPER_PY", "python3")
VOICE = os.environ["PIPER_VOICE"]

W, H = 1920, 1080
NAVY = (17, 72, 110)
DEEP = (10, 30, 50)
BG = (243, 245, 248)
INK = (25, 32, 40)
MUTED = (90, 100, 112)
GREEN = (22, 140, 80)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
XFADE = 0.5  # seconds of crossfade between pictures
PAD = 0.9  # silence after each narrated segment

# Each segment: narration, a headline, and pictures (screenshot file or a card), each with a caption.
# Spoken text spells out terms the voice would misread (C.C.D., x four oh two).
SEGMENTS = [
    dict(
        say="P2P Finance. Lending backed by identity, not collateral. Built on Concordium.",
        shots=[("card:title", "")],
    ),
    dict(
        say="Decentralized lending today demands a hundred and fifty percent collateral, because a borrower is just "
        "an address that can vanish. So on-chain credit only serves people who don't need a loan. "
        "On Concordium, every account is backed by a verified identity. We lend against that.",
        shots=[("card:problem", "")],
    ),
    dict(
        head="Verified agents",
        say="Two automated services run this app: a credit agency, and the platform's pool verifier. Both are "
        "registered agents on Concordium's Agent Registry. Before sending them anything, the website checks "
        "their badges, their agent card hashes, and that their owners hold verified identities.",
        shots=[("1-lender-01.png", "Both agents' badges are checked in the browser before anything is sent")],
    ),
    dict(
        head="Lender: zero-knowledge 18+ check",
        say="A lender must prove they are a verified adult before depositing. Their wallet sends a zero-knowledge "
        "proof that they are over eighteen. No name, no birth date. Deposit unlocks, and a hundred C.C.D. "
        "goes into the pool.",
        shots=[
            ("1-lender-02.png", "Deposit stays locked until the lender verifies"),
            ("1-lender-04.png", "Wallet: a zero-knowledge proof of age. The birth date is never shared"),
            ("1-lender-06.png", "Identity verified, 18+"),
            ("1-lender-09.png", "100 CCD deposited into the pool"),
        ],
    ),
    dict(
        head="Credit check, paid agent to agent (x402)",
        say="A borrower starts with a credit check, and signs the request in their wallet. The platform's agent "
        "then pays the credit agency's agent five C.C.D. over x four oh two, settled on-chain. "
        "Agent to agent payment. The borrower pays nothing.",
        shots=[
            ("2-borrower1-05.png", "The borrower signs the credit check request"),
            ("2-borrower1-06.png", "Approved. The platform's agent paid the agency's agent 5 CCD over x402"),
        ],
    ),
    dict(
        head="Tier credential, never the score",
        say="Next, the agency puts a digital credential in the borrower's wallet, using Web three I D. "
        "It holds only the credit tier. Tier two means good credit. "
        "The score itself never leaves the agency.",
        shots=[
            ("2-borrower1-08.png", "A Web3 ID credential: Credit Tier 2"),
            ("2-borrower1-10.png", "Credential in the borrower's wallet"),
        ],
    ),
    dict(
        head="Prove and borrow",
        say="To borrow, one zero-knowledge presentation proves tier two or higher, and age eighteen plus. "
        "The verifier checks it and signs a one-time approval, which the smart contract verifies on-chain "
        "before releasing the loan. A hundred C.C.D., at five percent, repaid in installments.",
        shots=[
            ("2-borrower1-12.png", "Zero-knowledge proof: credit tier at least 2"),
            ("2-borrower1-13.png", "...and age 18+, from the Concordium ID, in the same proof"),
            ("2-borrower1-15.png", "Loan released by the contract: 100 CCD, 105 to repay"),
        ],
    ),
    dict(
        head="The contract enforces the rules",
        say="The rules live in the contract, not the website. When the lender tries to withdraw money that is "
        "lent out, the chain refuses it.",
        shots=[("3-withdraw-02.png", "Withdrawing lent-out funds is refused on-chain")],
    ),
    dict(
        head="Poor credit is declined",
        say="A borrower with poor credit is simply declined. No credential, so no proof, and no loan.",
        shots=[("4-borrower3-05.png", "Declined: no credential, no loan")],
    ),
    dict(
        head="Repayments, and interest to lenders",
        say="When payments fall behind, the loan shows as behind. Paying what is overdue puts it back on schedule, "
        "and the interest raises the value of every lender's share.",
        shots=[
            ("5-repay-02.png", "Three payments overdue"),
            ("5-repay-05.png", "Arrears paid: back on schedule"),
            ("5-repay-06.png", "Pool value 100.04: the interest went to the lender"),
        ],
    ),
    dict(
        say="If a loan goes a full day overdue, it is marked defaulted on-chain, and only then does the agency "
        "revoke the borrower's credential, everywhere. Loans repaid on time never reach the agency, so no "
        "single party knows everything. Next: stablecoin loans, a reserve fund, and launch on main net.",
        shots=[("card:default", "")],
    ),
    dict(
        say="P2P Finance. Credit, without giving up your privacy.",
        shots=[("card:end", "")],
    ),
]


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


def centered(d, y, text, f, fill):
    w = d.textlength(text, font=f)
    d.text(((W - w) / 2, y), text, font=f, fill=fill)


def card(kind):
    img = Image.new("RGB", (W, H), DEEP)
    d = ImageDraw.Draw(img)
    # soft diagonal band for depth
    band = Image.new("L", (W, H), 0)
    ImageDraw.Draw(band).polygon([(0, H), (W * 0.55, 0), (W, 0), (W, H * 0.25), (W * 0.35, H)], fill=60)
    img.paste(Image.new("RGB", (W, H), NAVY), mask=band.filter(ImageFilter.GaussianBlur(80)))
    d = ImageDraw.Draw(img)
    white, soft = (255, 255, 255), (190, 210, 228)
    if kind in ("title", "end"):
        d.rounded_rectangle((W / 2 - 70, 250, W / 2 + 70, 390), 28, fill=NAVY, outline=(80, 140, 190), width=3)
        centered(d, 290, "P2P", font(58, True), white)
        centered(d, 440, "P2P Finance", font(110, True), white)
        centered(d, 590, "Lending backed by identity, not collateral", font(48), soft)
        if kind == "title":
            centered(d, 760, "Concordium Trusted Agents Hackathon  ·  live on testnet", font(34), soft)
        else:
            centered(d, 730, "p2p-finance-green.vercel.app", font(40, True), white)
            centered(d, 800, "github.com/rchak007/p2p-finance", font(36), soft)
    elif kind == "problem":
        centered(d, 170, "The problem", font(44, True), soft)
        centered(d, 260, "DeFi lending needs 150%+ collateral", font(76, True), white)
        lines = [
            "A borrower is just an address that can vanish",
            "So on-chain credit only serves people who don't need it",
        ]
        for i, t in enumerate(lines):
            centered(d, 420 + i * 80, t, font(46), soft)
        centered(d, 680, "On Concordium, every account has a verified identity.", font(52, True), white)
        centered(d, 770, "P2P Finance lends against identity and a credit tier.", font(46), (140, 220, 170))
    elif kind == "default":
        centered(d, 150, "No single party knows everything", font(66, True), white)
        rows = [
            ("", "Identity", "Score", "Loans"),
            ("Identity provider", "Yes", "No", "No"),
            ("Credit agency", "Yes", "Yes", "Defaults only"),
            ("Lenders & platform", "No", "Tier only", "Yes"),
            ("Public chain", "No", "No", "Pseudonymous"),
        ]
        xs = [360, 900, 1170, 1440]
        for r, row in enumerate(rows):
            y = 300 + r * 82
            for c, cell in enumerate(row):
                f = font(40, r == 0 or c == 0)
                col = soft if r == 0 else white
                if c == 0:
                    d.text((xs[0], y), cell, font=f, fill=col)
                else:
                    w = d.textlength(cell, font=f)
                    d.text((xs[c] - w / 2 + 60, y), cell, font=f, fill=col)
        centered(d, 760, "Default: marked on-chain, then the credential is revoked everywhere", font(40), soft)
        centered(d, 850, "Next: stablecoin loans  ·  reserve fund  ·  mainnet", font(46, True), (140, 220, 170))
    return img


def framed(shot, head, caption, step, total):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    # header strip
    d.rectangle((0, 0, W, 120), fill=NAVY)
    d.rounded_rectangle((60, 32, 152, 88), 14, fill=(255, 255, 255))
    d.text((74, 40), "P2P", font=font(34, True), fill=NAVY)
    d.text((185, 34), head, font=font(46, True), fill=(255, 255, 255))
    tag = f"{step} / {total}"
    d.text((W - 60 - d.textlength(tag, font=font(30)), 46), tag, font=font(30), fill=(190, 210, 228))
    # screenshot, scaled to fit, with shadow and border
    s = Image.open(SHOTS / shot).convert("RGB")
    box_w, box_h = 1640, 760
    scale = min(box_w / s.width, box_h / s.height, 1.8)
    s = s.resize((int(s.width * scale), int(s.height * scale)), Image.LANCZOS)
    x, y = (W - s.width) // 2, 150 + (box_h - s.height) // 2
    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((x - 4, y + 6, x + s.width + 4, y + s.height + 14), 18, fill=90)
    img.paste((180, 186, 194), mask=shadow.filter(ImageFilter.GaussianBlur(14)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((x - 3, y - 3, x + s.width + 3, y + s.height + 3), 14, fill=(214, 220, 228))
    img.paste(s, (x, y))
    # caption
    f = font(40, True)
    w = d.textlength(caption, font=f)
    d.rounded_rectangle(((W - w) / 2 - 30, 945, (W + w) / 2 + 30, 1025), 20, fill=(255, 255, 255), outline=(214, 220, 228), width=2)
    d.text(((W - w) / 2, 963), caption, font=f, fill=INK)
    d.text((60, H - 44), "Concordium testnet · real wallets, real transactions", font=font(24), fill=MUTED)
    return img


def tts(text, path):
    subprocess.run([PIPER_PY, "-m", "piper", "-m", VOICE, "-f", str(path), "--sentence-silence", "0.35"],
                   input=text.encode(), check=True, capture_output=True)


def wav_seconds(path):
    with wave.open(str(path)) as w:
        return w.getnframes() / w.getframerate()


def run(*args):
    subprocess.run(args, check=True, capture_output=True)


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    narrated = [s for s in SEGMENTS if "head" in s]
    shots, voice_parts = [], []  # (png, seconds)
    step = 0
    for i, seg in enumerate(SEGMENTS):
        vo = WORK / f"vo{i:02d}.wav"
        tts(seg["say"], vo)
        seconds = wav_seconds(vo) + PAD
        voice_parts.append((vo, seconds))
        if "head" in seg:
            step += 1
        each = seconds / len(seg["shots"])
        for j, (shot, caption) in enumerate(seg["shots"]):
            png = WORK / f"s{i:02d}_{j}.png"
            if shot.startswith("card:"):
                card(shot[5:]).save(png)
            else:
                framed(shot, seg["head"], caption, step, len(narrated)).save(png)
            shots.append((png, each))
        print(f"segment {i}: {seconds:5.1f}s, {len(seg['shots'])} picture(s)")

    total = sum(s for _, s in shots)
    print(f"total {total:.1f}s")
    if total > 180:
        sys.exit(f"too long: {total:.1f}s (limit 180)")

    # Voice track: each segment's narration padded with silence to its segment length.
    voice = WORK / "voice.wav"
    with wave.open(str(voice_parts[0][0])) as first:
        params = first.getparams()
    with wave.open(str(voice), "wb") as out:
        out.setparams(params)
        lead = int(params.framerate * 0.6)
        out.writeframes(b"\0\0" * lead)  # short lead-in before the first word
        for vo, seconds in voice_parts:
            with wave.open(str(vo)) as w:
                frames = w.readframes(w.getnframes())
            out.writeframes(frames)
            pad = int(seconds * params.framerate) - len(frames) // 2
            out.writeframes(b"\0\0" * max(pad, 0))
    lead_s = 0.6
    total += lead_s
    shots[0] = (shots[0][0], shots[0][1] + lead_s)

    # Picture track: still images joined by crossfades. Clip i lasts d_i + XFADE (the last d_i),
    # and crossfade k starts at sum(d_0..d_{k-1}), so the output lasts exactly sum(d_i).
    args = ["ffmpeg", "-y"]
    for k, (png, d) in enumerate(shots):
        args += ["-loop", "1", "-t", f"{d + (XFADE if k < len(shots) - 1 else 0):.3f}", "-i", str(png)]
    chains, prev, offset = [], "0:v", 0.0
    for k in range(1, len(shots)):
        offset += shots[k - 1][1]
        label = f"x{k}"
        chains.append(f"[{prev}][{k}:v]xfade=transition=fade:duration={XFADE}:offset={offset:.3f}[{label}]")
        prev = label
    chains.append(f"[{prev}]fade=t=in:st=0:d=0.8,fade=t=out:st={total - 1.2:.3f}:d=1.2,format=yuv420p[v]")
    pictures = WORK / "pictures.mp4"
    run(*args, "-filter_complex", ";".join(chains), "-map", "[v]", "-r", "30",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", str(pictures))

    # Music: a slow ambient pad, C - Am - F - G, 8 s per chord, generated (no licensing).
    chord = "if(lt(mod(t,32),8),{a},if(lt(mod(t,32),16),{b},if(lt(mod(t,32),24),{c},{d})))"
    roots = chord.format(a=130.81, b=110.00, c=87.31, d=98.00)
    thirds = chord.format(a=164.81, b=130.81, c=110.00, d=123.47)
    fifths = chord.format(a=196.00, b=164.81, c=130.81, d=146.83)
    tops = chord.format(a=261.63, b=220.00, c=174.61, d=196.00)
    env = "min(1,min(mod(t,8)/1.8,(8-mod(t,8))/1.8))"
    expr = (f"{env}*(0.30*sin(2*PI*({roots})*t)+0.22*sin(2*PI*({thirds})*t)+0.22*sin(2*PI*({fifths})*t)"
            f"+0.12*sin(2*PI*({tops})*t+0.6*sin(2*PI*0.2*t))+0.18*sin(2*PI*({roots})/2*t))")
    music = WORK / "music.wav"
    run("ffmpeg", "-y", "-f", "lavfi", "-i", f"aevalsrc='{expr}':s=44100:d={total + 2:.2f}",
        "-af", "lowpass=f=1800,aecho=0.8:0.75:90|170:0.35|0.25,volume=0.5", str(music))

    # Mix: voice on top, music ducked under it, whole track normalised for streaming.
    final = OUT / "p2p-finance-demo.mp4"
    run("ffmpeg", "-y", "-i", str(pictures), "-i", str(voice), "-i", str(music), "-filter_complex",
        "[1:a]aresample=44100,asplit=2[vo][key];"
        "[2:a]volume=0.35[m];"
        "[m][key]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=600[duck];"
        f"[vo][duck]amix=inputs=2:duration=first:normalize=0,afade=t=out:st={total - 1.5:.3f}:d=1.5,"
        "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
        "-shortest", "-movflags", "+faststart", str(final))
    print(f"wrote {final}")


if __name__ == "__main__":
    main()
