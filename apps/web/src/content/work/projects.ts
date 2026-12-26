import amIBeingPwned from "./am-i-being-pwned.webp";
import animatedAvatar from "./animated-avatar.webp";
import arcio from "./arcio.webp";
import cubeAuthn from "./cubeauthn.webp";
import deathMail from "./deathmail.webp";
import hopalong from "./hopalong-redux.webp";
import jobStream from "./jobstream.webp";
import lighterFuel from "./lighterfuel.webp";
import linkedOut from "./linkedout.webp";
import pearAI from "./pearai.webp";
import pgpTools from "./pgp-tools.webp";
import spotifyDisplay from "./spotify-display.webp";

export type LinkKind = "website" | "research" | "paper" | "chrome" | "firefox" | "github" | "npm";

export interface ProjectLink {
  kind: LinkKind;
  url: string;
  /** For extra ones, which are only on the project's own page */
  label?: string;
}

export interface Project {
  slug: string;
  title: string;
  /** One line, for the list */
  summary: string;
  text: string;
  links: ProjectLink[];
  image?: { src: string; alt: string };
  /** Left out for people coming from these sites */
  hideFromSource?: string[];
}

export const projects: Project[] = [
  {
    slug: "am-i-being-pwned",
    title: "Am I Being Pwned?",
    summary: "Finds out what browser extensions are really doing.",
    text: "Search for a browser extension to find out what it's really doing, or scan one yourself. Made by Bay Area Labs.",
    links: [
      { kind: "website", url: "https://amibeingpwned.com/" },
      { kind: "research", url: "https://amibeingpwned.com/blog" },
    ],
    image: { src: amIBeingPwned, alt: "The Am I Being Pwned homepage: Find out what is spying on you" },
  },
  {
    slug: "cubeauthn",
    title: "CubeAuthn",
    summary: "Use a Bluetooth Rubik's cube as a passkey.",
    text: "CubeAuthn turns a Bluetooth Rubik's cube into a WebAuthn authenticator. The keys for your passkeys are generated from the way the cube is scrambled.",
    links: [
      { kind: "paper", url: "https://ieeexplore.ieee.org/document/11280260" },
      { kind: "chrome", url: "https://chromewebstore.google.com/detail/cubeauthn/koncigmbjmoapojihipbpfnmgkhmdlfl" },
      { kind: "github", url: "https://github.com/Acorn221/CubeAuthn" },
      { kind: "npm", label: "Cube library", url: "https://www.npmjs.com/package/gan-i3-356-bluetooth" },
    ],
    image: { src: cubeAuthn, alt: "The CubeAuthn logo" },
  },
  {
    slug: "pgp-tools",
    title: "PGP Tools",
    summary: "Encrypts and signs things in your browser.",
    text: "An open source extension for PGP and age encryption. The encryption is written in Rust and runs in WebAssembly, away from the rest of the extension, and you can unlock your keys with a passkey.",
    links: [
      { kind: "chrome", url: "https://chromewebstore.google.com/detail/pgp-tools-encrypt-decrypt/pgpcdgggohpbombhkffjoiiafdlfcpgp" },
      { kind: "github", url: "https://github.com/Am-I-Being-Pwned/PGP-Tools" },
      { kind: "research", label: "Release post", url: "https://amibeingpwned.com/blog/pgp-tools-release" },
    ],
    image: { src: pgpTools, alt: "PGP Tools open beside a page, encrypting a message" },
  },
  {
    slug: "deathmail",
    title: "DeathMail",
    summary: "Encrypted messages that send after you die.",
    text: "Send messages after you kick the bucket. They're end-to-end encrypted with your passkey, so you have control over the keys.",
    links: [{ kind: "website", url: "https://deathmail.ai/" }],
    image: { src: deathMail, alt: "The DeathMail homepage, with messages people might leave behind" },
  },
  {
    slug: "lighterfuel",
    title: "LighterFuel",
    summary: "Shows when a Tinder profile was made.",
    text: "A Chrome extension for spotting fake profiles and scams on Tinder. It works out when each profile was made from its database ID, and searches for its photos elsewhere in one click.",
    links: [
      { kind: "chrome", url: "https://chrome.google.com/webstore/detail/lighterfuel-for-tinder/bmcnbhnpmbkcpkhnmknmnkgdeodfljnc" },
      { kind: "github", url: "https://github.com/J4A-Industries/LighterFuel-For-Tinder" },
    ],
    hideFromSource: ["instagram.com", "l.instagram.com"],
    image: { src: lighterFuel, alt: "Want to see when your matches made their Tinder? Get LighterFuel" },
  },
  {
    slug: "linkedout",
    title: "LinkedOut",
    summary: "Dislikes for LinkedIn.",
    text: "Adds anonymous 💩 reactions to LinkedIn. It does exactly what it says on the tin, and it does it well.",
    links: [
      { kind: "website", url: "https://linkedout.lol/" },
      { kind: "chrome", url: "https://chromewebstore.google.com/detail/linkedout-dislikes-for-li/dlcpbhmggchfghnagkpifgddnhgolgfg" },
      { kind: "firefox", url: "https://addons.mozilla.org/en-US/firefox/addon/linkedout/" },
    ],
    image: { src: linkedOut, alt: "The LinkedOut homepage: Dislikes for LinkedIn" },
  },
  {
    slug: "pearai",
    title: "PearAI",
    summary: "An open source AI code editor.",
    text: "I worked on the editor and its app as part of the PearAI team. It's a code editor with AI built in, and it's open source.",
    links: [
      { kind: "website", url: "https://www.trypear.ai/" },
      { kind: "github", url: "https://github.com/trypear/pearai-master" },
    ],
    image: { src: pearAI, alt: "The PearAI homepage: The AI Code Editor for Your Next Project" },
  },
  {
    slug: "animated-avatar",
    title: "Animated Avatar",
    summary: "Makes your LinkedIn photo move.",
    text: "LinkedIn's servers are fine with animated photos, but the website flattens them before they're uploaded. This extension swaps your GIF back in after that. It does HDR photos too.",
    links: [
      { kind: "chrome", url: "https://chromewebstore.google.com/detail/animated-avatar-for-linke/laidoffaabcipjcloapddebnleahecbf" },
      { kind: "github", url: "https://github.com/Acorn221/linkedin-custom-profile-images" },
    ],
    image: { src: animatedAvatar, alt: "Make your LinkedIn photo move" },
  },
  {
    slug: "warpstore",
    title: "Warpstore",
    summary: "A database that runs on your graphics card.",
    text: "An experiment to see how fast a database can get if it runs on a GPU. It works with anything that talks to MySQL, and on my 3080 it was about 15 times faster than DuckDB across the ClickBench queries, with 10 million rows. It's an early alpha, built with a lot of help from AI.",
    links: [{ kind: "github", url: "https://github.com/Acorn221/Warpstore" }],
  },
  {
    slug: "hopalong-redux",
    title: "Hopalong Redux",
    summary: "An 80s fractal, in 3D.",
    text: "Flies through patterns made by the Hopalong attractor. This is a fork of the original, tuned with machine learning so the patterns still show up on low resolution screens. It was on the big screen at the Computing Society's 80s, 90s and 00s nights.",
    links: [
      { kind: "website", url: "https://acorn221.github.io/hopalong-redux/" },
      { kind: "github", url: "https://github.com/Acorn221/hopalong-redux" },
    ],
    image: { src: hopalong, alt: "Rings of neon squares, getting smaller towards the middle" },
  },
  {
    slug: "spotify-display",
    title: "Spotify display",
    summary: "Shows what I'm listening to, on e-paper.",
    text: "A little e-paper screen that shows the song that's playing, with a Spotify code you can scan to play it yourself. It runs on an ESP32, which sleeps when there's nothing to do.",
    links: [{ kind: "github", url: "https://github.com/Acorn221/SpotifyDisplayLILYGO" }],
    image: { src: spotifyDisplay, alt: "A small e-paper screen that says I'm listening to: Sheila by Jamie T, above a Spotify code" },
  },
  {
    slug: "vanity-extension-ids",
    title: "Vanity extension IDs",
    summary: "Finds Chrome extension IDs with words in them.",
    text: "Chrome extension IDs come from a key, so with enough keys you can get one that spells something. This tries millions of them a second on a graphics card. It's how PGP Tools got an ID that starts with pgp.",
    links: [{ kind: "github", url: "https://github.com/Acorn221/vanity-extension-id-generator" }],
  },
  {
    slug: "snap2calendar",
    title: "Snap2Calendar",
    summary: "Puts Snapchat birthdays in your calendar.",
    text: "An extension that exports your friends' birthdays from Snapchat to your calendar, with notifications.",
    links: [
      { kind: "chrome", url: "https://chrome.google.com/webstore/detail/snap2calendar-birthday-ex/hejjegjbfaabkgaejceenfeeeocbocmk" },
      { kind: "github", url: "https://github.com/J4A-Industries/Snap2Calendar-Birthday-Export" },
    ],
  },
  {
    slug: "jobstream",
    title: "JobStream",
    summary: "Writes cover letters and job applications.",
    text: "Generates cover letters and answers the questions on job applications, so you can apply for more of them without the quality dropping.",
    links: [
      { kind: "chrome", url: "https://chromewebstore.google.com/detail/jobstream/ifflolleankklchmbldadfafffobjocj" },
      { kind: "github", url: "https://github.com/acorn221/JobStream" },
    ],
    image: { src: jobStream, alt: "Streamline your job applications" },
  },
  {
    slug: "disease-classifier",
    title: "Disease classifier",
    summary: "Predicts Alzheimer's and skin cancer from images.",
    text: "My final year project at university. I compared different base models for transfer learning to see which was best at classifying Alzheimer's and skin cancer, then analysed and optimised the results.",
    links: [
      { kind: "website", url: "https://acorn221.github.io/RHUL-FYP-Deployment/" },
      { kind: "github", url: "https://github.com/Acorn221/RHUL-Final-Year-Project/" },
    ],
  },
  {
    slug: "omegle-anti-nudity",
    title: "Omegle Anti-Nudity",
    summary: "Censored nudity on Omegle.",
    text: "My first popular extension, made when I was bored at the start of lockdown. It spotted nudity in video chats and covered it up, and was installed over 25,000 times before Omegle shut down.",
    links: [
      { kind: "github", url: "https://github.com/Acorn221/Omegle-Anti-Nudity" },
      { kind: "research", label: "Why Omegle failed", url: "https://a.rno.tt/blog/why-omegle-failed" },
    ],
  },
  {
    slug: "arcio",
    title: "Arcio",
    summary: "Attendance and timetables for schools.",
    text: "A system for schools and universities to take attendance and manage timetables, which I worked on with friends. I did most of the database, along with the frontend design and some of the backend. Funding and university got in the way of finishing it, so we open sourced the code.",
    links: [
      { kind: "website", url: "https://arcio-uk.github.io/Sales-Website/" },
      { kind: "github", url: "https://github.com/arcio-uk" },
      { kind: "github", label: "Test data generator", url: "https://github.com/arcio-uk/Common-transfer-file-CTF-Test-Data-Generator" },
    ],
    image: { src: arcio, alt: "The Arcio website, with timetables, attendance and imports" },
  },
];

const getSource = () => {
  try {
    return new URL(document.referrer).hostname.toLowerCase();
  } catch {
    return "";
  }
};

const source = getSource();

export const visibleProjects = projects.filter(
  ({ hideFromSource }) => !hideFromSource?.includes(source),
);
