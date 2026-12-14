// The same twelve-hour dial, step sizes and phrasing as Classroom Stack's TeachingClockWidget.
const numbers = [
  "twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "quarter", "sixteen", "seventeen",
  "eighteen", "nineteen", "twenty", "twenty-one", "twenty-two", "twenty-three",
  "twenty-four", "twenty-five", "twenty-six", "twenty-seven", "twenty-eight", "twenty-nine", "half",
];

function inWords(hour: number, minute: number) {
  if (!minute) return `${numbers[hour]} o'clock`;
  const n = Math.min(minute, 60 - minute);
  const amount = n % 5 ? `${numbers[n]} minute${n === 1 ? "" : "s"}` : numbers[n];
  return minute > 30
    ? `${amount} to ${numbers[(hour + 1) % 12]}`
    : `${amount} past ${numbers[hour]}`;
}

export function setupElapsedTime(board: HTMLElement) {
  const get = <T extends Element = HTMLElement>(selector: string) => board.querySelector<T>(selector)!;
  const slides = board.querySelectorAll<HTMLElement>(".slide");
  const face = get<SVGSVGElement>(".face");
  const hour = get<SVGGElement>(".hour");
  const minute = get<SVGGElement>(".minute");
  const step = get<HTMLSelectElement>("select");
  const digital = get(".digital");
  const words = get(".words");
  const showDigits = get("[data-digital]");
  const showWords = get("[data-words]");
  const labels = get("[data-labels]");
  const hide = get("[data-hide]");
  const prev = get<HTMLButtonElement>("[data-prev]");
  const next = get<HTMLButtonElement>("[data-next]");

  let page = 0;
  let time = 0;
  let masked = false;
  let digitsOn = true;
  let wordsOn = false;
  let drag: { pointer: number; hand: SVGGElement } | undefined;

  function render() {
    const h = Math.floor(time / 60) || 12;
    const m = time % 60;
    hour.setAttribute("transform", `rotate(${time / 2})`);
    minute.setAttribute("transform", `rotate(${m * 6})`);
    hour.setAttribute("aria-valuenow", String(h));
    minute.setAttribute("aria-valuenow", String(m));

    const hidden = masked || !(digitsOn || wordsOn);
    digital.hidden = masked || !digitsOn;
    digital.textContent = digital.hidden ? "" : `${h}:${String(m).padStart(2, "0")}`;
    words.hidden = !hidden && !wordsOn;
    words.textContent = hidden ? "What time is it?" : wordsOn ? inWords(h, m) : "";
    hide.textContent = hidden ? "Show the time" : "Hide the time";
    showDigits.setAttribute("aria-pressed", String(!digital.hidden));
    showWords.setAttribute("aria-pressed", String(!hidden && wordsOn));
  }

  function reset() {
    const [h, m] = slides[page]!.dataset.start!.split(":");
    time = (Number(h) * 60 + Number(m)) % 720;
    render();
  }

  function changePage(index: number) {
    if (index < 0 || index >= slides.length) return;
    slides[page]!.hidden = true;
    page = index;
    slides[page]!.hidden = false;
    get(".count").textContent = `Page ${page + 1} of ${slides.length}`;
    prev.disabled = page === 0;
    next.disabled = page === slides.length - 1;
    reset();
  }

  prev.onclick = () => changePage(page - 1);
  next.onclick = () => changePage(page + 1);
  get("[data-reset]").onclick = reset;
  get("[data-random]").onclick = () => {
    const interval = Number(step.value);
    time = Math.floor(Math.random() * (720 / interval)) * interval;
    masked = true;
    render();
  };
  hide.onclick = () => {
    if (!digitsOn && !wordsOn) {
      digitsOn = true;
      masked = false;
    } else {
      masked = !masked;
    }
    render();
  };
  showDigits.onclick = () => {
    digitsOn = masked || !digitsOn;
    masked = false;
    render();
  };
  showWords.onclick = () => {
    wordsOn = masked || !wordsOn;
    masked = false;
    render();
  };
  labels.onclick = () => {
    const on = labels.getAttribute("aria-pressed") !== "true";
    labels.setAttribute("aria-pressed", String(on));
    get<SVGGElement>(".labels").style.display = on ? "" : "none";
    face.setAttribute("viewBox", on ? "-244 -244 488 488" : "-200 -200 400 400");
  };

  function moveBy(delta: number) {
    if (!delta) return;
    time = (time + delta + 720) % 720;
    render();
  }

  function turn(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const bounds = face.getBoundingClientRect();
    const x = event.clientX - bounds.x - bounds.width / 2;
    const y = event.clientY - bounds.y - bounds.height / 2;
    if (Math.hypot(x, y) < bounds.width * 0.05) return;
    const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1;
    const cycle = drag.hand === minute ? 60 : 720;
    const interval = Number(step.value);
    const target = Math.round(turn * cycle / interval) * interval;
    // Use the shortest change so the hour follows the minute hand across 12 in either direction.
    let delta = target - time % cycle;
    if (delta > cycle / 2) delta -= cycle;
    if (delta < -cycle / 2) delta += cycle;
    moveBy(delta);
  }

  for (const hand of [hour, minute]) {
    hand.onkeydown = event => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const direction = { ArrowUp: 1, ArrowRight: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      event.stopPropagation();
      moveBy(direction * (hand === minute ? Number(step.value) : 60));
    };
    hand.onpointerdown = event => {
      if (drag || event.button !== 0) return;
      event.preventDefault();
      // When the hands overlap, grab the short hand near the centre, or the long one at its tip.
      const hits = document.elementsFromPoint(event.clientX, event.clientY);
      const selected = hits.some(hit => hour.contains(hit)) ? hour : hand;
      selected.focus({ preventScroll: true });
      drag = { hand: selected, pointer: event.pointerId };
      face.setPointerCapture(event.pointerId);
      face.classList.add("dragging");
    };
  }
  face.onpointermove = turn;
  face.onlostpointercapture = event => {
    if (event.pointerId === drag?.pointer) {
      drag = undefined;
      face.classList.remove("dragging");
    }
  };
  reset();
}
