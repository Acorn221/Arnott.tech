import amIBeingPwned from "./am-i-being-pwned.webp";
import cubeAuthn from "./cubeauthn.webp";
import deathMail from "./deathmail.webp";
import hopalong from "./hopalong-redux.webp";
import linkedOut from "./linkedout.webp";

export interface Project {
  slug: string;
  title: string;
  /** One line, for the list */
  summary: string;
  text: string;
  links: { label: string; url: string }[];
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
      { label: "Website", url: "https://amibeingpwned.com/" },
      { label: "Research", url: "https://amibeingpwned.com/blog" },
    ],
    image: { src: amIBeingPwned, alt: "The Am I Being Pwned homepage: Find out what is spying on you" },
  },
  {
    slug: "cubeauthn",
    title: "CubeAuthn",
    summary: "Use a Bluetooth Rubik's cube as a passkey.",
    text: "CubeAuthn turns a Bluetooth Rubik's cube into a WebAuthn authenticator. The keys for your passkeys are generated from the way the cube is scrambled.",
    links: [
      { label: "Paper", url: "https://ieeexplore.ieee.org/document/11280260" },
      { label: "Chrome", url: "https://chromewebstore.google.com/detail/cubeauthn/koncigmbjmoapojihipbpfnmgkhmdlfl" },
      { label: "GitHub", url: "https://github.com/Acorn221/CubeAuthn" },
    ],
    image: { src: cubeAuthn, alt: "The CubeAuthn logo" },
  },
  {
    slug: "deathmail",
    title: "DeathMail",
    summary: "Encrypted messages that send after you die.",
    text: "Send messages after you kick the bucket. They're end-to-end encrypted with your passkey, so you have control over the keys.",
    links: [{ label: "Website", url: "https://deathmail.ai/" }],
    image: { src: deathMail, alt: "The DeathMail homepage, with messages people might leave behind" },
  },
  {
    slug: "lighterfuel",
    title: "LighterFuel",
    summary: "Shows when a Tinder profile was made.",
    text: "A Chrome extension for spotting fake profiles and scams on Tinder. It works out when each profile was made from its database ID, and searches for its photos elsewhere in one click.",
    links: [
      { label: "Chrome", url: "https://chrome.google.com/webstore/detail/lighterfuel-for-tinder/bmcnbhnpmbkcpkhnmknmnkgdeodfljnc" },
      { label: "GitHub", url: "https://github.com/Acorn221/LighterFuel-For-Tinder" },
    ],
    hideFromSource: ["instagram.com", "l.instagram.com"],
  },
  {
    slug: "linkedout",
    title: "LinkedOut",
    summary: "Dislikes for LinkedIn.",
    text: "Adds anonymous 💩 reactions to LinkedIn. It does exactly what it says on the tin, and it does it well.",
    links: [
      { label: "Website", url: "https://linkedout.lol/" },
      { label: "Chrome", url: "https://chromewebstore.google.com/detail/linkedout-dislikes-for-li/dlcpbhmggchfghnagkpifgddnhgolgfg" },
      { label: "Firefox", url: "https://addons.mozilla.org/en-US/firefox/addon/linkedout/" },
    ],
    image: { src: linkedOut, alt: "The LinkedOut homepage: Dislikes for LinkedIn" },
  },
  {
    slug: "hopalong-redux",
    title: "Hopalong Redux",
    summary: "An 80s fractal, in 3D.",
    text: "Flies through patterns made by the Hopalong attractor. This is a fork of the original, tuned with machine learning so the patterns still show up on low resolution screens. It was on the big screen at the Computing Society's 80s, 90s and 00s nights.",
    links: [
      { label: "Website", url: "https://acorn221.github.io/hopalong-redux/" },
      { label: "GitHub", url: "https://github.com/Acorn221/hopalong-redux" },
    ],
    image: { src: hopalong, alt: "Rings of neon squares, getting smaller towards the middle" },
  },
  {
    slug: "jobstream",
    title: "JobStream",
    summary: "Writes cover letters and job applications.",
    text: "Generates cover letters and answers the questions on job applications, so you can apply for more of them without the quality dropping.",
    links: [
      { label: "Chrome", url: "https://chromewebstore.google.com/detail/jobstream/ifflolleankklchmbldadfafffobjocj" },
      { label: "GitHub", url: "https://github.com/acorn221/JobStream" },
    ],
  },
  {
    slug: "snap2calendar",
    title: "Snap2Calendar",
    summary: "Puts Snapchat birthdays in your calendar.",
    text: "An extension that exports your friends' birthdays from Snapchat to your calendar, with notifications.",
    links: [
      { label: "Chrome", url: "https://chrome.google.com/webstore/detail/snap2calendar-birthday-ex/hejjegjbfaabkgaejceenfeeeocbocmk" },
      { label: "GitHub", url: "https://github.com/J4A-Industries/Snap2Calendar-Birthday-Export" },
    ],
  },
  {
    slug: "disease-classifier",
    title: "Disease classifier",
    summary: "Predicts Alzheimer's and skin cancer from images.",
    text: "My final year project at university. I compared different base models for transfer learning to see which was best at classifying Alzheimer's and skin cancer, then analysed and optimised the results.",
    links: [
      { label: "Website", url: "https://acorn221.github.io/RHUL-FYP-Deployment/" },
      { label: "GitHub", url: "https://github.com/Acorn221/RHUL-Final-Year-Project/" },
    ],
  },
  {
    slug: "arcio",
    title: "Arcio",
    summary: "Attendance and timetables for schools.",
    text: "A system for schools and universities to take attendance and manage timetables, which I worked on with friends. I did most of the database, along with the frontend design and some of the backend. Funding and university got in the way of finishing it, so we open sourced the code.",
    links: [
      { label: "Website", url: "https://arcio-uk.github.io/Sales-Website/" },
      { label: "GitHub", url: "https://github.com/arcio-uk" },
      { label: "Test data generator", url: "https://github.com/arcio-uk/Common-transfer-file-CTF-Test-Data-Generator" },
    ],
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

/** Which piece of the cube is this project's */
export const getPiece = (project: Project) => projects.indexOf(project);

export const visibleProjects = projects.filter(
  ({ hideFromSource }) => !hideFromSource?.includes(source),
);
