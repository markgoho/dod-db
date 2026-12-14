/**
 * Claim Check page: our Claim Check video, large, with the claims panel
 * beside it; card times are on the video's own timeline. While the video plays, the claim being made is marked and scrolled into
 * view in the panel (the page itself never scrolls); clicking a claim, or
 * opening the page at #claim-N, plays the video from just before it.
 */

interface ClaimPlayer {
  getCurrentTime(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
}

interface ClaimPlayerApi {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars?: Record<string, number>;
      events?: { onReady?: () => void };
    },
  ) => ClaimPlayer;
}

/** The page's window, with what the YouTube IFrame API adds to it. */
const page = globalThis as unknown as {
  YT?: ClaimPlayerApi;
  onYouTubeIframeAPIReady?: () => void;
};

/** Segments in the supercut already start just before the claim. */
const LEAD_IN_SECONDS = 0;
/** A claim stays marked at least this long after it starts. */
const MIN_ACTIVE_SECONDS = 15;
const POLL_MS = 250;

interface Card {
  element: HTMLElement;
  start: number;
  until: number;
}

function loadApi(): Promise<ClaimPlayerApi> {
  return new Promise(resolve => {
    if (page.YT?.Player) {
      resolve(page.YT);
      return;
    }
    const previous = page.onYouTubeIframeAPIReady;
    page.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(page.YT!);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
}

function init(): void {
  const host = document.querySelector<HTMLElement>(".claim-player__video");
  const panel = document.querySelector<HTMLElement>(".claim-player__panel");
  const videoId = host?.dataset["videoId"];
  if (!host || !panel || !videoId) return;

  const cards: Card[] = [
    ...panel.querySelectorAll<HTMLElement>(".claim-card"),
  ].map(element => {
    const start = Number(element.dataset["start"]);
    const end = Number(element.dataset["end"]);
    return {
      element,
      start,
      until: Math.max(end, start + MIN_ACTIVE_SECONDS),
    };
  });

  let player: ClaimPlayer | undefined;
  let active: Card | undefined;

  const mark = (card: Card | undefined) => {
    if (card === active) return;
    active?.element.classList.remove("is-active");
    active = card;
    if (!card) return;
    card.element.classList.add("is-active");
    // Scroll the panel only, never the page.
    panel.scrollTo({
      top: card.element.offsetTop - panel.offsetTop - 8,
      behavior: "smooth",
    });
  };

  const play = (card: Card) => {
    const at = Math.max(0, card.start - LEAD_IN_SECONDS);
    mark(card);
    if (player) {
      player.seekTo(at, true);
      player.playVideo();
    } else {
      start(at);
    }
  };

  const start = (at: number, autoplay = 1) => {
    const mount = document.createElement("div");
    host.replaceChildren(mount);
    void loadApi().then(YT => {
      player = new YT.Player(mount, {
        videoId,
        playerVars: {
          autoplay,
          cc_load_policy: 0,
          rel: 0,
          start: Math.floor(at),
        },
        events: {
          onReady: () => {
            setInterval(() => {
              const t = player?.getCurrentTime() ?? 0;
              mark(cards.findLast(c => c.start - 1 <= t && t < c.until));
            }, POLL_MS);
          },
        },
      });
    });
  };

  for (const card of cards) {
    card.element
      .querySelector(".claim-card__play")
      ?.addEventListener("click", event => {
        event.preventDefault();
        history.replaceState(undefined, "", `#${card.element.id}`);
        play(card);
      });
  }

  // The facade loads the player on first click.
  host.querySelector("a")?.addEventListener("click", event => {
    event.preventDefault();
    start(0);
  });

  const linked = cards.find(
    c => `#${c.element.id}` === globalThis.location.hash,
  );
  if (linked) {
    mark(linked);
    start(Math.max(0, linked.start - LEAD_IN_SECONDS), 0);
  }
}

init();
