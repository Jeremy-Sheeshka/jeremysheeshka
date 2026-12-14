#!/usr/bin/env python3
"""Record one narration take per slide, then combine the takes and PowerPoint into an MP4."""

import fcntl
import math
import shutil
import signal
import subprocess
import tempfile
import textwrap
import wave
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile


MATERIALS = Path(__file__).resolve().parent
VIDEO_FOLDER = Path.home() / "Videos" / "ETEC543-tour"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
SAMPLE_RATE = 48_000
LIMIT_SECONDS = 8 * 60
LIMIT_FRAMES = LIMIT_SECONDS * SAMPLE_RATE


def read_transcript(path):
    with ZipFile(path) as doc:
        root = ElementTree.fromstring(doc.read("word/document.xml"))
    sections = []
    for paragraph in root.findall(f".//{W}body/{W}p"):
        words = "".join(t.text or "" for t in paragraph.iter(f"{W}t")).strip()
        style = paragraph.find(f"{W}pPr/{W}pStyle")
        if style is not None and style.get(f"{W}val") == "Heading1":
            sections.append((words, []))
        elif sections and words:
            sections[-1][1].append(words)
    if not sections or any(not paragraphs for _, paragraphs in sections):
        raise ValueError("Give each slide a Heading 1 and a spoken paragraph in the transcript.")
    return sections


def ask(prompt):
    return input(prompt).strip().lower()


def saved_frames(take):
    try:
        with wave.open(str(take), "rb") as audio:
            if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) == (1, 2, SAMPLE_RATE):
                return audio.getnframes()
    except (FileNotFoundError, EOFError, wave.Error):
        pass
    return 0


def minutes_seconds(frames):
    minutes, seconds = divmod(math.ceil(frames / SAMPLE_RATE), 60)
    return f"{minutes}:{seconds:02d}"


def record_take(target):
    target.unlink(missing_ok=True)
    with subprocess.Popen(
        ["pw-record", "--channels=1", f"--rate={SAMPLE_RATE}", "--format=s16", str(target)],
        stdin=subprocess.DEVNULL, start_new_session=True,
    ) as mic:
        try:
            input("Recording now. Speak, then press Enter to stop. ")
        finally:
            if mic.poll() is None:
                mic.send_signal(signal.SIGINT)
                try:
                    mic.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    mic.kill()
                    mic.wait()
                    raise OSError("The microphone did not finish saving. Try that slide again.")
    if mic.returncode not in (0, -signal.SIGINT, 128 + signal.SIGINT):
        raise OSError("Microphone recording stopped unexpectedly. Check the input in Sound settings and try again.")
    try:
        with wave.open(str(target), "rb") as audio:
            if audio.getnframes() and any(
                chunk.strip(b"\0") for chunk in iter(lambda: audio.readframes(SAMPLE_RATE), b"")
            ):
                return
    except (OSError, EOFError, wave.Error):
        pass
    raise OSError("No microphone audio was captured. Select your microphone in Sound settings and try again.")


def narrate(section, saved_take):
    title, paragraphs = section
    width = max(28, min(shutil.get_terminal_size().columns - 2, 78))
    print(f"\n{title}\n")
    for paragraph in paragraphs:
        print(textwrap.fill(paragraph, width), end="\n\n")
    if ask("Press Enter to start recording, or type B to go back. "):
        return
    with tempfile.TemporaryDirectory(dir=saved_take.parent) as scratch:
        candidate = Path(scratch) / "take.wav"
        while True:
            record_take(candidate)
            while True:
                choice = ask("Enter keeps this take. L listens, R records again, B goes back. ")
                if choice == "":
                    candidate.replace(saved_take)
                    print("Take saved.")
                    return
                if choice == "l":
                    subprocess.run(["pw-play", str(candidate)], check=False)
                elif choice == "r":
                    break
                elif choice == "b":
                    return


def export_video(powerpoint, takes, destination):
    with tempfile.TemporaryDirectory(prefix=".tour-", dir=destination.parent) as temp:
        work = Path(temp).resolve()
        # A private profile allows export while the deck is also open in Impress.
        subprocess.run([
            "libreoffice", "-env:UserInstallation=" + (work / "profile").as_uri(),
            "--headless", "--convert-to", "pdf:impress_pdf_Export", "--outdir", str(work),
            str(powerpoint.resolve()),
        ], check=True)
        pdf = work / (powerpoint.stem + ".pdf")
        if not pdf.is_file():
            raise OSError("LibreOffice could not render the PowerPoint. Check that it opens in Impress.")
        subprocess.run([
            "pdftoppm", "-scale-to-x", "1280", "-scale-to-y", "720", "-png", str(pdf), str(work / "slide")
        ], check=True)
        images = sorted(work.glob("slide-*.png"), key=lambda f: int(f.stem.split("-")[-1]))
        if len(images) != len(takes):
            raise ValueError("The PowerPoint and transcript need the same number of slides, in the same order.")

        timeline = ["ffconcat version 1.0"]
        with wave.open(str(work / "narration.wav"), "wb") as joined:
            joined.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
            for image, take in zip(images, takes, strict=True):
                with wave.open(str(take), "rb") as audio:
                    if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, SAMPLE_RATE):
                        raise ValueError(f"Record {take.name} again with this recorder.")
                    frames = audio.getnframes()
                    if frames == 0:
                        raise ValueError(f"{take.name} is empty. Record that slide again.")
                    timeline.extend([f"file '{image.name}'", f"duration {frames / SAMPLE_RATE:.8f}"])
                    while data := audio.readframes(SAMPLE_RATE):
                        joined.writeframesraw(data)
            if joined.tell() > LIMIT_FRAMES:
                raise ValueError("The narration exceeds eight minutes. Choose a slide to shorten in the recorder.")
        # The concat demuxer needs a final image to apply the last slide's duration.
        timeline.append(f"file '{images[-1].name}'")
        (work / "slides.ffconcat").write_text("\n".join(timeline) + "\n", encoding="utf-8")
        subprocess.run([
            "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
            "-f", "concat", "-i", "slides.ffconcat", "-i", "narration.wav",
            "-map", "0:v:0", "-map", "1:a:0", "-vf", "fps=25,format=yuv420p",
            "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "20",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-shortest",
            "-t", str(LIMIT_SECONDS), "tour.mp4",
        ], cwd=work, check=True)
        (work / "tour.mp4").replace(destination)


def tour():
    for command in ("pw-record", "pw-play", "libreoffice", "pdftoppm", "ffmpeg"):
        if not shutil.which(command):
            raise OSError(f"The recorder needs {command}. It could not be found.")
    sections = read_transcript(MATERIALS / "narration-transcript.docx")
    takes_folder = VIDEO_FOLDER / "takes"
    takes_folder.mkdir(exist_ok=True, parents=True)
    takes = [takes_folder / f"slide-{n:02}.wav" for n in range(1, len(sections) + 1)]
    video = VIDEO_FOLDER / "report-card-tour.mp4"
    with (VIDEO_FOLDER / ".recorder.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Another tour recorder is already open. Return to that terminal to continue.")
            return
        print(f"\nETEC 543 video tour\nYour recordings are saved in {VIDEO_FOLDER}.")
        while True:
            print()
            lengths = [saved_frames(take) for take in takes]
            for take, frames, (title, _) in zip(takes, lengths, sections, strict=True):
                if frames:
                    status = f"Saved  {minutes_seconds(frames):>4}"
                else:
                    status = "Redo" if take.is_file() else "To do"
                print(f"  {status:11}  {title}")
            total = sum(lengths)
            print(f"\nSaved narration   {minutes_seconds(total)} of {minutes_seconds(LIMIT_FRAMES)}")
            if total > LIMIT_FRAMES:
                print(f"Over the limit by {minutes_seconds(total - LIMIT_FRAMES)}. Choose a slide number to shorten a take.")
            next_slide = next((i for i, frames in enumerate(lengths) if not frames), None)
            if next_slide is None and total > LIMIT_FRAMES:
                next_slide = lengths.index(max(lengths))
            default = f"opens slide {next_slide + 1}" if next_slide is not None else "makes your MP4"
            choice = ask(f"\nEnter {default}. Or type a slide number, or Q to close. ")
            if choice == "q":
                return
            if choice == "" and next_slide is None:
                print("Making the MP4 from your saved takes and slides …", flush=True)
                export_video(MATERIALS / "report-card-tour.pptx", takes, video)
                print(f"\nYour video is ready.\n{video}")
                return
            if choice == "":
                index = next_slide
            elif choice.isascii() and choice.isdecimal() and 1 <= int(choice) <= len(sections):
                index = int(choice) - 1
            else:
                continue
            try:
                narrate(sections[index], takes[index])
            except OSError as error:
                print(error)


if __name__ == "__main__":
    try:
        tour()
    except (KeyboardInterrupt, EOFError):
        print("\nYou can resume from your saved takes.")
    except (OSError, ValueError, wave.Error, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Could not finish the tour. {error}")
