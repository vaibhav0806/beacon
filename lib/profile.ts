import type { CandidateProfile } from "@/lib/types";

export const CANDIDATE_PROFILE: CandidateProfile = {
  name: "Vaibhav Pandey",
  headline:
    "CS'25 backend/blockchain engineer with 3+ years building Web3, backend, and infra systems.",
  location: "India",
  email: "vaibhav.pandey0806@gmail.com",
  githubUrl: "https://github.com/vaibhav0806",
  linkedinUrl: "https://linkedin.com/in/vaibhav0806",
  calendlyUrl: "https://calendly.com/vaibhav-pandey0806/30min",
  targetRoles: ["full-time new-grad", "early engineer", "founding engineer"],
  companies: ["CoinDCX/Okto", "VALA", "Instadapp", "Push Chain"],
  achievements: ["Base Fellow", "Solana Grantee", "Arweave Grantee", "10x Hackathon Winner"],
  strengths: [
    "Go/Node.js/Python backend systems",
    "Solidity/Rust Web3 systems",
    "cross-chain wallet, OMS, portfolio, swaps, and perps infrastructure",
    "Solana swap infrastructure and websocket gateways",
    "high-scale microservices used by millions of users"
  ],
  proofLinks: [
    {
      label: "era",
      url: "https://github.com/vaibhav0806/era",
      note: "Personal agent orchestrator using Go and containerized task execution."
    },
    {
      label: "prophet",
      url: "https://github.com/vaibhav0806/prophet",
      note: "Autonomous prediction-market arbitrage agent."
    },
    {
      label: "tech-digest",
      url: "https://github.com/vaibhav0806/tech-digest",
      note: "HN/Product Hunt aggregator with Telegram delivery."
    }
  ]
};
