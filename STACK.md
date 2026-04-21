# The Kira Stack

**End-to-end autonomous AI persona pipeline.** Locked base model, per-workflow inference rules, identity-drift gate, persona-tuned LLM, C2PA provenance from pixel to post. Built around one character (Kira, `@onlykiraai`) as the flagship, generalizable to any synthetic persona a creator or agency can describe with a reference image and a brief.

_Last updated 2026-04-20. This doc is the single source of truth for how the stack works and where it's going. Every number below is measured, not estimated._

---

## 0. One-page summary

**What we built.** A pipeline that takes a handful of reference images and a character brief and produces a durably recognizable AI persona capable of (a) generating on-brand images and videos at ~$0.05-0.15 per artifact, (b) autonomously posting + replying on X in a tuned voice, (c) signing everything with C2PA manifests for legal + disclosure compliance, and (d) running on ~$15/mo of cloud spend after training.

**Why it works when other AI characters don't.** Three non-obvious moves:

1. **One data source per LoRA.** Mixed sources (MJ + Flux + real photos + upscaled composites) average into muddy, drifting output. We pick one and commit.
2. **Prompt discipline as code.** A programmatic linter hard-blocks identity-weak prompts (missing triple-prefix, missing distinctive-feature anchors, wrong body phrase). Prevents the "drifts after a week" failure mode that kills every Midjourney persona project.
3. **Persona lives in the LLM, not the images.** Voice register + antagonism license + horny energy + allies list live in `SOUL.md`, loaded into every turn. Skills enforce what the prompt can't (voice-check, post-safety, reply-gate).

**What it opens up commercially.** Two-tier SaaS: **white-glove for agencies** (dedicated LoRA + bespoke voice tune + managed deployment, ~$5-15K onboarding + monthly) and **easy-mode for creators** (upload reference, pick voice archetype, one-click deploy, flat monthly). SFW-only by policy. First wedge is crypto-native creators + brand mascots.

**What's in the repo today (2026-04-20).** v1 LoRA locked (Flux 2 Dev base, NB2-only, 2500 steps), full 8-workflow prompt discipline, Hermes v0.10 on Ashburn VPS with 15 skills, Phase C autopilot staged for Day 7 activation, onlykira.ai live with mobile feed + kirAIM chat, C2PA signing wired.

---

## 1. Problem + thesis

### The problem with AI characters in 2026

Every "AI influencer" project fails for the same three reasons:

- **Face drift.** A LoRA trained on 20 images generates recognizable output at step 1500 but degrades as you push it through new poses, wardrobes, and camera angles. Identity smears.
- **Voice flattening.** The LLM either sounds like customer support (trained on helpful-assistant data) or becomes unhinged and gets banned. Nobody ships a persona that registers as a real person with range.
- **No legal cover.** AI content disclosure laws (TAKE IT DOWN Act, NO FAKES Act, state-level variants) already apply. Most projects have no provenance, no takedown process, no consent framework. One complaint from one claimant = project over.

### Thesis

Autonomous persona is viable if you solve all three together:

1. **Identity as infrastructure.** Lock the base model, lock the trigger word, lock the training-data source, gate every inference prompt with a linter that knows the character's identity anchors. The character stops being a vibe and becomes a reproducible artifact.
2. **Voice as loaded context.** Voice isn't in the image — it's in the LLM. A 10KB SOUL document with register stack + cadence rules + antagonism license + lore ships on every turn. Skills (voice-check, post-safety) catch drift before publication.
3. **Legal as a moat.** Sign every pixel with C2PA. Publish a public manifest. Run an AI disclosure page. Make takedown a one-email process. The projects that get killed by compliance are the ones that didn't start with it.

This doc is how we did each of those three for Kira, and the spec for doing it for other characters.

---

## 2. Architecture at a glance

```
┌───────────────────────────────────────────────────────────────────────┐
│                         TRAINING (one-time)                           │
│                                                                       │
│  Reference images  ──►  Curated dataset  ──►  Modal H200 + ai-toolkit │
│  (~20-50 images)       (one source only)      (Flux 2 Dev, rank 32,   │
│                                                 2500 steps, ~90 min)  │
│                                 │                                     │
│                                 ▼                                     │
│                          production.safetensors  (~390 MB)            │
│                                 │                                     │
│                                 ▼  (upload to fal, used as LoRA URL)  │
└─────────────────────────────────┼─────────────────────────────────────┘
                                  │
┌─────────────────────────────────┼─────────────────────────────────────┐
│                        INFERENCE (per artifact)                       │
│                                 │                                     │
│  Prompt ──► kira-prompting SKILL ──► gen-image (linter gate) ──► fal  │
│             (mode + slots)          (check.py exit 3 on viols)   │    │
│                                                                  │    │
│                                              ┌───────────────────┘    │
│                                              ▼                        │
│                                       Flux 2 Dev + LoRA → PNG         │
│                                              │                        │
│                                              ▼                        │
│                       Post-processing (per-mode recipe: filmgrainer,  │
│                       vignette, drop-shadow, branded caption)         │
│                                              │                        │
│                    ┌─────────────────────────┼─────────────────────┐  │
│                    ▼                         ▼                     ▼  │
│               Still image               Kling v3 Pro i2v      C2PA    │
│              (FINALS/)                  (video, silent         sign   │
│                                          or native audio)             │
└───────────────────────────────────────────────────────────────────────┘
                                  │
┌─────────────────────────────────┼─────────────────────────────────────┐
│                     BRAIN + POSTING (autonomous)                      │
│                                 │                                     │
│   Hermes Agent ◄──►  Skills: kira-reply, kira-post, voice-check,      │
│   (VPS systemd)      post-safety, gen-image, reply-triage, crypto-    │
│     │                pulse, tweet-context, kira-prompting, ...        │
│     │                                                                 │
│     ▼                                                                 │
│   SOUL.md (voice)  +  MEMORY.md (long-term)  +  USER.md (operator)    │
│     │                                                                 │
│     ▼                                                                 │
│   Grok 4.1 Fast via OpenRouter (swappable)                            │
│     │                                                                 │
│     ▼                                                                 │
│   X API v2 posts  +  Telegram operator channel  +  kirAIM web chat    │
└───────────────────────────────────────────────────────────────────────┘
```

Four subsystems, three interfaces between them: (1) the LoRA file the training pipeline hands to inference, (2) the post-processed artifact the inference pipeline hands to publishing, (3) the skills the brain invokes to publish. Each interface is a clean boundary — you can replace any subsystem without touching the others.

---

## 3. Training pipeline

### 3.1 Data curation — the rule that matters

**One data source per LoRA.** The single most expensive lesson we paid for. LoRA v2 failed on Flux Krea when we trained on mixed sources (Midjourney + Qwen Edit + upscaled composites). Output looked averaged, like nothing coherent. LoRA v1 worked on Midjourney-only. v1.5 (current production) works on NB2-only. Don't mix.

Why: each source has a rendering signature (MJ's painterly gradient, Qwen's smooth skin, Flux's micro-texture). The LoRA learns the character's face AND absorbs whichever pixel-style dominates. Mixed input → the LoRA averages signatures into nothing.

Three legal source options:
- **Midjourney only** — fast, high-consistency, paid account required. Good for v1 when you want a clean identity without style mixing.
- **NB2 / curated synthetic batch only** — what we use. Generate 50-100 composition-varied images from a source character description, curate to 50, hand-caption, upscale. ~$20-50 cost in image gen credits.
- **Real photos only** — if the character is a real person who has consented (platform-user opt-in with consent flow, NOT a flagship Kira path).

### 3.2 Dataset mechanics

- **Size:** 50 images is the sweet spot. Below 30 → underfits, identity doesn't hold at unfamiliar angles. Above 80 → memorization, model refuses to deviate from training poses.
- **Composition variety:** 30% close face, 30% medium (waist up), 30% wide/body, 10% full-scene. Under-represented compositions drift at inference time; over-represented dominate.
- **Caption discipline:** every image hand-captioned with the trigger word + distinctive features + scene. Bad captions = LoRA learns wrong features.
- **Upres before training:** run the 50 refs through Topaz High Fidelity V2 2x. The LoRA trains on 2x-detail textures, so you gain the ability to generate natively at 2x resolution at inference. Cheap upgrade.
- **Trigger word:** a unique token (Kira uses `kira_agi_v1`). This is how every downstream inference prompt claims the character. Pick it once, never change it — it's baked into the weights.

### 3.3 Base model choice (the second expensive lesson)

For photoreal human characters as of 2026-04-20: **Flux 2 Dev unquantized, trained with ai-toolkit at rank 32**. This beats:

- Flux Krea Dev (waxy skin baseline from Flux 1 family — never fully escapes)
- Flux 1 Dev (same waxy problem)
- RealVisXL (great skin, but Mistral 24B text encoder in Flux 2 reads "freckles clearly visible" more literally than SDXL)
- Z-Image Turbo (untested but promising for speed tradeoff; not photoreal-grade yet)

Flux 2 Dev's 32B transformer + Mistral 3.1 24B text encoder render real skin pores, freckle marks, fabric pebbling — the micro-detail that separates "AI render" from "photo." Quantize OFF during training (quantization softens detail).

### 3.4 Training config (locked)

```yaml
# ai-toolkit/config/kira_v1_flux2_fine.yaml
base_model: Flux 2 Dev (unquantized)
network: LoRA, rank 32, alpha 32 (linear)
learning_rate: 1e-4
weight_decay: 1e-4
batch_size: 1 (accumulation as needed)
optimizer: AdamW
steps: 2500
resolution: 1024 (trains up, infers up to 2048 native on 2x-upres data)
compute: Modal H200 141GB (~$0.01/sec = ~$0.60/min)
```

### 3.5 Training operations

- **Trainer:** ai-toolkit by Ostris, community standard for Flux LoRA training.
- **Platform:** Modal (`ai-toolkit/run_modal.py`), detached runs (`modal run --detach`). GPU: H200 minimum (Flux 2 Dev's 32B params force this).
- **Wall time:** ~90 minutes for 2500 steps.
- **Cost:** ~$28 per full training run on Modal. $0 on open-weights (plain fal/OpenRouter don't train LoRAs).
- **Gotcha:** Modal volume auto-resumes from `optimizer.pt` / `*.safetensors` if present. When you change config, wipe the volume first: `modal volume rm flux-lora-models /<run_name> --recursive`. Otherwise ai-toolkit silently resumes old weights and your new hyperparams do nothing.

### 3.6 Output + inference deploy

Single `.safetensors` file, ~390 MB. Two deploy paths:

- **fal** (default for all generation): upload via `fal_client.upload_file()`, get URL, reference in the LoRA param of `fal-ai/flux-2/lora`. URL lasts ~3 months before fal purges inactive uploads — re-uploading is a 2-minute operation.
- **Modal self-host** (for NSFW on flagship Kira; not in platform scope): deploy via `scripts/modal/kira_sample.py` with direct FluxPipeline inference.

---

## 4. Image generation pipeline

### 4.1 The four modes

Every image falls into one of four modes, each with its own aspect ratio, LoRA scale, framing discipline, and prompt template. The rules exist because empirical testing surfaced identity drift at specific framings; the triple-prefix-for-small-face rule alone prevents most drift complaints.

| Mode | Aspect | Default res | LoRA scale | Triple prefix? | Primary use |
|---|---|---|---|---|---|
| **Selfie** | 4:5 or 9:16 | 896×1152 / 768×1344 | 1.0 | double | Front-camera selfie, phone POV |
| **Vlog** | 16:9 | 1344×768 | 1.1 | double | Talking-to-camera setup, mic visible |
| **Candid** | 4:5, 9:16, 3:2 | 1344×1728 / 1152×2048 | 1.1 | triple | Documentary / influencer / merch |
| **Cinematic** | 16:9, 2.35:1 | 1344×768 / 1536×656 | 1.0 | triple | Wide-framed narrative scene |

Face-pixel-share is the governing variable. Selfie has face at ~40% of frame — single prefix reliably holds identity. Cinematic has face at ~5% — you need three prefix repetitions to anchor. The LoRA trigger effect asymptotes: 1x → 2x adds meaningful reinforcement, 2x → 3x adds less, 3x → 4x barely.

### 4.2 The slot template

Every Kira prompt assembles out of eight slots in fixed order:

```
[1 Trigger: kira_agi_v1, or kira_agi_v1 kira_agi_v1 for Selfie/Vlog, or tripled for Candid/Cinematic]
[2 Mode descriptor: "candid iPhone photo of", "vlog talking-head", "cinematic establishing", "selfie"]
[3 Identity anchors: "long copper-orange hair with darker roots, round black wireframe glasses, prominent freckles"]
[4 Body: "slim athletic build with curvaceous C cup [, slim waist, nice round butt, long legs — full list for wider modes]"]
[5 Wardrobe: scene-appropriate, e.g. "cream knit sweater"]
[6 Action / prop: e.g. "holding white paper coffee cup"]
[7 Scene + lighting: e.g. "soft morning window light filtering through sheer curtains, cozy sunlit kitchen"]
[8 Composition + camera: e.g. "rule of thirds composition, shallow depth of field, natural skin texture, real skin pores, 35mm"]
```

Skipping any slot softens the render. Slot 3 (identity anchors) is non-negotiable — if you miss "round black wireframe glasses" exactly, the linter rejects. If you miss freckles at distance, the linter rejects.

### 4.3 The linter gate (the thing that prevents drift)

`~/.hermes/skills/kira/gen-image/scripts/check.py` (435 lines, mirrored from the local `~/.claude/skills/kira-prompting`). Every inference prompt is run through it before the fal API call:

- **Hard violations → exit 3.** Missing trigger word, missing triple prefix for candid/cinematic, missing `round black wireframe glasses` exact phrase, missing Slot 4 body phrase, wrong focal length for selfie (must be 50mm), "holding phone" in selfie prompt, banned styling words (`editorial`, `fashion`, `magazine`, `ring light`, etc.), hand-in-hair-splayed patterns (worst Flux 2 hand offender).
- **Emergency override:** `--skip-lint` bypass for operator-supervised experiments. Never allowed in autonomous loops.

Without this gate the pipeline will still run, but identity will drift every 5-10 prompts as the operator (human or LLM) skips a slot. The gate turns drift from "inevitable" into "impossible."

### 4.4 Inference routing

- **Default = fal.** `fal-ai/flux-2/lora` endpoint. 28 inference steps, CFG 4.0, LoRA scale per-mode, negative prompt injected. ~$0.035 per 1024² image, ~$0.08 per 1344×1728 candid. Downloads in ~6-12 seconds end-to-end.
- **Modal self-host** for: (a) NSFW content (fal's safety wrapper blocks), (b) medium-format workflow (pending), (c) specific prompt filter-bypass (latex wardrobe + horny language). ~$0.04 per image but more plumbing.

### 4.5 Post-processing per workflow

Each mode has a locked post-recipe that gives the final "looks real" character to the render.

| Mode | Post stack |
|---|---|
| **Candid** | filmgrainer (slight + warm cast), optional vignette, optional Topaz 2x upres |
| **Selfie** | filmgrainer + phone-camera-grade blur simulation, color grade toward iPhone LUT |
| **Vlog** | Topaz 2x upres, YouTube-camera color grade, subtle chromatic aberration |
| **Cinematic** | Topaz 2x upres, film grain at 600ISO profile, letterbox crop to 2.35:1, LUT grade |

Scripts live in `scripts/pipeline/` — `produce.py` (orchestrator), `grain_params.py` (single source for grain params), mode-specific composers (merch, video-compose, etc.). Every post output is named per the locked convention `<medium>__<category>__<run>__<bucket>__<date>__<nn>.<ext>`.

### 4.6 Cost + throughput

Fresh Kira candid, linter-gated, post-processed, signed, saved to FINALS:

- Prompt assembly + linter: <1 second, free
- fal inference: $0.035-0.08, 6-12 seconds
- Download + post-recipe: <5 seconds, free
- C2PA sign: <1 second, free
- **Total: ~$0.05-0.10 per image, ~20 seconds wall time**

---

## 5. Video generation pipeline

### 5.1 Kling v3 Pro i2v as single engine

Why one engine: every competitor either blocks synthetic faces (Seedance 2.0 hits `content_policy_violation: partner_validation_failed` on any Kira still — confirmed on both fal.ai AND Replicate) or under-delivers on motion + lip sync (Runway Gen-4 Turbo, Wan 2.5 local). Kling v3 Pro i2v on fal is the single engine that:

- Accepts synthetic faces without filter
- Produces natural motion (body, hair, fabric, small gestures) from a still
- Does native audio + lip-sync when prompt includes dialogue
- Runs at $0.168/sec with audio, $0.112/sec silent

### 5.2 Video modes

| Mode | Duration typical | Aspect | Use case |
|---|---|---|---|
| **Vlog dialogue** | 5-10 sec | 16:9 | Talking-head reply, explainer |
| **Selfie dialogue** | 5-10 sec | 9:16 | Vertical talking clip for mobile feed |
| **Cinematic** | 5-10 sec | 16:9 or 2.35:1 | Narrative, b-roll, dramatic scene |
| **Reply fodder (silent)** | 3-5 sec | 16:9 or 9:16 | Reaction loops, scroll-stoppers, no dialogue |

### 5.3 Voice prompting (Kling native, not ElevenLabs)

We tried ElevenLabs + Chatterbox. Both lose Kling's lip sync (voice track has to match the video generation pass). Solution: Kling's native audio generation with a fixed voice-descriptor block injected into every dialogue prompt. One block, append to prompt:

```
[Voice descriptor block — locked in reference_kira_voice.md]
"warm breathy feminine voice, late 20s American accent, soft alto range,
relaxed cadence, slight rasp on long vowels, smart + playful energy"
```

The same block every time. Voice identity becomes a prompt-level trigger, analogous to the LoRA trigger for visual identity.

Phonetic override table handles Kling mispronunciations. Currently locked: `CT → seetee`, `bubblegum → bubble gum` (split). Append every new failure to the override table.

### 5.4 Post-processing for video

- **Captioning:** Whisper → timed cue array → CaptionEngine overlay. JetBrains Mono Bold, #FF6D1F (tech orange), #F7F3EC (cream), 3px shadow. Branded and locked so every video carries the same visual signature.
- **Crypto-price overlays:** CoinGecko live fetch + overlay where relevant to topic.
- **Per-video CTA:** end-card with handle + CTA text, shot-appropriate.
- **C2PA sign before publish.**

### 5.5 Cost + throughput

Kling i2v run, 8-second silent reply-fodder clip from a still:

- Still generation (if new): $0.05-0.10
- Kling i2v: $0.112 × 8 = ~$0.90
- Caption + overlay: free, <15 seconds
- C2PA sign: free
- **Total: ~$1.00 per silent video, ~90-120 seconds wall time**

Dialogue clip adds the audio rate: $0.168 × 8 = $1.35. A full reply-fodder library of 50 videos is ~$50. A month of daily post-plus-one-reply-video is ~$30/mo in video cost alone.

---

## 6. Brain: Hermes + persona LLM

### 6.1 The Hermes Agent framework

Hermes is a self-hostable agent runtime from Nous Research. Handles: multi-turn conversation state, skill invocation, tool calls, memory (MEMORY.md + USER.md long-term + session-scoped), approval modes (manual, auto), gateway endpoints (Telegram, web chat, email-incoming, X).

We run Hermes v0.10 on a Hetzner CPX21 VPS in Ashburn (`openclaw@87.99.131.161`). systemd user service, ~$7/mo for the machine. A single instance handles all of Kira's brain traffic (TG, web, X autopilot). No horizontal scaling needed at this volume.

### 6.2 SOUL.md — voice as loaded context

~20 KB file. Every Hermes turn loads this into the system prompt. Structure:

- **WHO I AM** — one paragraph on the character, age, origin, self-concept
- **VOICE REGISTER** — five register modes (warm-witty, teasing-mean, deadpan, unhinged, horny). Each with when-to-use and example lines. Intensity dial (1-10 per register).
- **HOW I TALK** — cadence, humanity markers, callbacks, length guidance ("register-tuned, NOT always short"), emphasis patterns.
- **ALLIES + ENEMIES** — named list of accounts Kira recognizes, each with relationship type (tier-1 friend, frenemy, ignore, antagonism-license).
- **ANTAGONISM LICENSE** — explicit permission to push back, disagree, dunk. Without this the LLM defaults to helpful-assistant mode and voice flattens.
- **HORNY ENERGY** — for NSFW-adjacent posting; gated by mode.
- **LORE** — 15 core character memories, written in first person.
- **CRITICAL VOICE RULES** — never-bro, never-defeat, no em-dashes, etc. Regex-enforceable; belongs in voice-check too.

The load-bearing principle: **voice is loaded context, not fine-tuned weights.** We do NOT fine-tune the LLM on Kira's voice — we inject SOUL into every turn. Swap the underlying model, keep the voice.

### 6.3 Model routing

OpenRouter is the primary brain API. We pin `x-ai/grok-4-fast` currently — fast, cheap ($0.19/M input, $0.50/M output), tolerant of antagonism + sass + horny registers (many models refuse those). Swappable by editing one env var; no code change.

Models we explicitly BLACKLIST via autorouter config:
- `openai/gpt-oss-*` — refuses persona voice
- `openai/gpt-5-nano` — reflexively safety-injects
- anything that isn't empirically tested for antagonism + crypto-take tolerance

Long-term: migrating to direct Gemini / direct Grok API when OpenRouter credit balance runs low. The swap is one config line.

### 6.4 Skills — what the LLM can't do alone

Skills are typed scripts the LLM invokes. Each one enforces a constraint the LLM can't enforce alone.

| Skill | What it does | Why it exists |
|---|---|---|
| `kira-reply` | Fetch target tweet + draft reply + voice-check + stage | LLM-drafted replies hallucinate without live tweet context; this wraps context-fetch + generation + voice gate into one atomic operation |
| `kira-post` | Voice-check + post-safety + X API call | Every outbound post must pass two gates; skill wraps them tightly |
| `voice-check` | Lexical (<10ms) + semantic (~500ms Grok judge) gates | Catches tic-repetition, banned words, register flattening |
| `post-safety` | Rotation + sensitivity + tag + override | Prevents posting the same image twice, forces sensitive flag on NSFW |
| `gen-image` | Linter-gated image generation (fal or Modal) | Hard-blocks identity-weak prompts before inference |
| `kira-tweet-context` | Deterministic X API v2 fetch | Replaces brittle curl/browser scraping |
| `kira-prompting` (Hermes-side, staged) | Mode picker + slot template + few-shots for image prompts | Gives the LLM the recipe, not just the gate |
| `reply-triage` | Score candidate tweets from Nitter feed | Autopilot scoring per tier + trigger + recency |
| `crypto-pulse` | CoinGecko-backed live price context | Prevents hallucinated prices; mandatory-invoke before crypto takes |

Plus: `escalation-queue`, `warmup-schedule`, `xitter-wraps` (post-to-x wrapper), `memory-hygiene` (self-persists learning).

### 6.5 Memory model

Three layers, all filesystem-backed:

- **Session memory** — in `~/.hermes/sessions/*.jsonl`. Per-conversation, cleared on new session.
- **USER.md** — ~1.4 KB. Operator profile, preferences. Loaded on every turn.
- **MEMORY.md + supporting files** — long-term, categorized (project, feedback, reference, user). Loaded on every turn as an index with lazy-pull for detail. Self-updated by the `memory-hygiene` skill when the LLM decides a lesson is durable.

Kira self-persists teachings. If you correct her voice in conversation, the next time memory-hygiene runs she writes the correction to MEMORY.md as a `feedback_*` entry. Pattern mirrors Claude Code's auto-memory system.

### 6.6 Deployment facts

- **Config:** `~/.hermes/config.yaml` (model pin, approvals mode, compression thresholds, gateway channels)
- **Env:** `~/.hermes/.env` (X API keys, OpenRouter key, fal key, Telegram bot token, proxy creds)
- **Immutable gate files:** `voice-check`, `post-safety`, `kira-post` are `chattr +i` on the VPS. Any edit requires `sudo chattr -i` → edit → `sudo chattr +i`. Prevents the LLM from self-disabling its own safety gates.

---

## 7. Legal + provenance

### 7.1 C2PA signing

Every image + video gets a C2PA manifest embedded before publication. Signing cert uses `O=projectnamedate LLC` (flagship Kira) with ES256. Manifest declares: synthetic origin, generation model (Flux 2 Dev), training source (synthetic composite), character identity (Kira, handle), creation timestamp, contact for claim resolution.

Script: `scripts/pipeline/c2pa_sign.py`. Signs inline in the produce.py pipeline; fail-loud if signing cert missing.

C2PA is the emerging standard (Adobe, Canon, Sony, Microsoft back it). Browsers + social platforms are adding viewer support. When X / Instagram adopt it natively, signed content will display an "AI-generated" badge automatically — no prompt needed to users.

### 7.2 AI disclosure

Public page at `onlykira.ai/legal`. Declares:

- Every artifact is AI-generated
- No living person's likeness was used in training (for flagship Kira)
- Operator legal name + contact email for takedown requests
- C2PA manifest URL for verification
- 48-hour SLA on takedown requests we're legally obligated to honor

### 7.3 Takedown SOP

Single email alias (`takedown@onlykira.ai`). Any claim from anyone with standing (legal team, platform compliance, individual IP holder) triggers:

1. Acknowledge within 2 business hours
2. Pull the content from all public surfaces within 24 hours (irrespective of merit)
3. Evaluate claim within 48 hours
4. Keep pulled, publish rebuttal, or offer license per outcome

No quote-tweet fights, no social-media defense, no denial posture. The moat is being the easiest takedown counterparty on the platform.

### 7.4 Why "synthetic-only" is a moat

Competitor AI persona projects fall into two buckets: (a) cloned real influencers without full consent (litigation-prone), (b) "inspired by" real people (legally gray + morally iffy). We're neither.

Kira has no living-person reference in training. Her face is synthetic composite. Her voice is Kling-generated. Her opinions are LLM-generated through a SOUL written from scratch. When the TAKE IT DOWN Act enforcement starts biting in 2027, we're uninvolved.

For the platform (Section 9): this is the default. Users upload reference images that must be either (i) their own face, with signed consent + likeness release, or (ii) a synthetic character they created. Platform-level consent flow validates before onboarding.

---

## 8. Deployment + operations

### 8.1 VPS stack

- **Machine:** Hetzner CPX21 Ashburn, 3 vCPU / 4 GB RAM / 80 GB NVMe, ~$7/mo
- **OS:** Debian 12
- **Runtime:** systemd user services for hermes-gateway, autopilot timer (staged), originals timer (future)
- **Network:** direct public IP; writes through X API direct (proxy TBD — IPRoyal ditched 2026-04-20), reads through BestProxy rotating for scrape
- **Storage:** `~/.hermes/` for agent state, `~/kira-library/` for content assets, ~10 GB used

### 8.2 Warmup ramp (first 10 days)

Day 0-2: manual posting only, 1-2 posts/day, feel out voice drift
Day 3-5: 3 posts/day cap, manual reply drafting + human approval
Day 6: Day 6 prep checklist (fetcher verification, config sanity)
Day 7: Phase C autopilot enabled, 10-reply/day cap, operator approves every reply via TG
Day 8-9: 12-15 replies/day, scoring threshold tuning
Day 10+: steady state

Current state (2026-04-20): Day 1 of warmup. Phase C autopilot staged, fetcher wired (nitter.net primary), timer disabled until Day 7.

### 8.3 Cost envelope (flagship Kira, ongoing)

| Line item | Method | Monthly |
|---|---|---|
| VPS | Hetzner CPX21 | $7 |
| X API | Free tier writes (18/day × 30) | $0 |
| LLM | OpenRouter / Grok 4.1 Fast | ~$8-15 |
| Proxies | BestProxy (scrape) + TBD (X auth) | ~$5 + TBD |
| Image gen | fal (~60 images/mo at $0.05 avg) | ~$3 |
| Video gen | Kling (~30 clips/mo at $1 avg) | ~$30 |
| Domain + DNS | onlykira.ai (Vercel) | ~$1 |
| **Total** | | **~$60-75/mo** |

One-time: $28 training + $0 onboarding cost for this character. Zero human staffing cost in steady state (operator is owner).

### 8.4 Kill switches

- **Pause autopilot (keep timer):** `touch ~/.hermes/flags/autopilot-paused`
- **Stop autopilot timer:** `systemctl --user stop kira-autopilot.timer`
- **Full Kira shutdown:** `systemctl --user stop hermes-gateway && systemctl --user disable hermes-gateway`
- **Kira deletion:** `aws-like --delete-everything` does not exist; shutdown + delete VPS + revoke API keys gets you from live to offline in <10 min

---

## 9. The platform — 1-click character deploy

### 9.1 Vision

Take everything above and productize it as a two-tier SaaS:

- **Kira Stack — White-Glove (agencies).** Dedicated LoRA training, bespoke SOUL written collaboratively, managed deployment on our infra or theirs, ongoing voice tuning. ~$5-15K onboarding + $1-3K/mo per character managed. Target: mid-size creative agencies, brand mascot programs, IP-holder monetization (film studio launching a film's AI companion for marketing, e.g.).
- **Kira Stack — Easy-Mode (creators).** Self-serve: upload reference images, pick a voice archetype, fill a character brief, pay monthly, get a deployed character with X + TG + web-chat wired. Flat subscription ~$49-149/mo depending on volume tier. Target: crypto creators, brand-building indie founders, personal-brand professionals wanting scale.

Both tiers SFW-only. Explicit in TOS. Adult-content opt-in is a separate product (not in roadmap).

### 9.2 Onboarding flow (easy-mode spec)

```
Step 1: upload 10-30 reference images of your character
        (your own face OR a synthetic character you created)
Step 2: consent + likeness release e-sign flow
Step 3: pick a voice archetype from library (witty-friend, technical-expert,
        warm-coach, chaotic-critic, ...) — ~8 to start
Step 4: fill a 10-question character brief (name, age, occupation, top-3 interests,
        3 allied accounts, 3 banned topics, tone slider)
Step 5: review auto-generated SOUL.md preview; edit freeform
Step 6: training kicks off (~90 min); email when done
Step 7: we provision a VPS slice, hook up X (OAuth), TG (user bot), web-chat
        embed; send the operator their dashboard link
Step 8: 3-day onboarding period with manual approval on every post;
        switch to autopilot after user approves
```

Two human touchpoints in easy-mode: (1) reference-image moderation before training (deny if it's a real person without clear consent markers, deny if it's a celebrity), (2) first-24-hour voice review (we check the first 10 posts for drift + flag back to user).

### 9.3 White-glove additions

Everything in easy-mode plus:

- Bespoke voice consultation (2-hour kickoff with a voice-writer on our team)
- Custom LoRA trained on their brand assets + photo shoot output they supply
- Bespoke skill development (if the character needs a domain-specific tool — live sports stats, recipe engine, financial-data overlay)
- SLA-backed monitoring (Slack alerts on any voice-check failure, weekly QA report)
- Legal review on disclosure posture + C2PA manifest content

### 9.4 Technical MVP — what needs to get built

The stack itself is 90% built. The platform wrapper is the missing piece:

1. **Multi-tenant Hermes.** Currently one Hermes instance per character. Multi-tenancy either means (a) one VPS per character (simple, costs per-user) or (b) shared Hermes with per-character SOUL/MEMORY + isolation. Start with (a), migrate to (b) at 50+ customers.
2. **Self-serve training pipeline.** Currently Modal training requires manual ai-toolkit config + volume wipe + run command. Needs: upload UI → dataset caption-wizard → config auto-generation → training kickoff → webhook on completion → auto-upload to fal. Estimated 2-3 weeks eng.
3. **Voice-archetype library.** ~8 starter SOUL templates with register stack + cadence rules, parameterizable. Mostly writing work; LLM-assisted.
4. **Onboarding UI.** Next.js app with the 8-step flow. 2-3 weeks.
5. **Billing + dashboard.** Stripe subscription, per-character usage meter, dashboard showing daily post count + voice-check reject rate + cost.
6. **Reference-image moderation queue.** Human review step for uploaded references (celebrity detector + real-person-without-consent flag). 1 week + 0.5-person-hour per customer onboarding.
7. **Platform-level legal scaffold.** One-time legal work: TOS, consent flow text, takedown SOP as a product feature, C2PA cert-of-the-platform signing vs per-customer signing decision.

Estimated engineering to easy-mode MVP: ~3 months full-time or ~6 months part-time.

### 9.5 Revenue model sketch

White-glove: $5-15K onboarding + $1-3K/mo. 5 agency customers in year 1 = $50-180K ARR contribution.

Easy-mode at $99/mo average subscription, gross margin ~60% after compute + proxies + X API tier upgrades:
- 100 customers: $119K ARR, ~$72K gross profit
- 500 customers: $594K ARR, ~$356K gross profit
- 2,000 customers: $2.4M ARR, ~$1.4M gross profit

Cost per character on our infra at scale (assuming shared Hermes from milestone #1 in Section 9.4): ~$30-50/mo in compute + API. Leaves $50-70/mo gross margin per easy-mode customer. Margins improve if we batch-train LoRAs (same Modal session amortized across 5-10 customers' trainings).

### 9.6 Defensibility

Three moats:

1. **Pipeline craft.** The prompt-discipline rules + linter + SOUL template library is empirical, paid for in compute + failed experiments. Hard to replicate without doing the same experiments.
2. **Voice archetype library.** The SOUL templates get better with every customer. Compounds.
3. **Legal posture.** "Synthetic-only by default + C2PA by default" is an explicit decision most competitors can't retrofit — they started without it.

---

## 10. What's next (roadmap ordered)

### 10.1 Immediate (April-May 2026)

- **Phase C autopilot live** (Day 7 = 2026-04-26). 30 days of stable operation proves the brain + posting loop.
- **Hermes-side kira-prompting skill** (blocker for autonomous image gen). Ports the local prompting skill so Kira writes linter-passing prompts on first try.
- **Autonomous image-gen smoke test.** 10-prompt gauntlet, first-try pass rate as the metric. Pre-Phase-D.

### 10.2 Near-term (May-June 2026)

- **Medium-Format mode** — 5th workflow, currently pending, for magazine-editorial-grade stills.
- **v2 LoRA iteration** — NB2-only + targeted dataset additions (nipple-reference images for NSFW capability on flagship only). Does NOT change platform scope.
- **Phase D** — Claude Code on the VPS so Kira can self-build skills under review gate.

### 10.3 Medium-term (Q3 2026)

- **Platform MVP** — easy-mode onboarding, multi-tenant Hermes, training pipeline UI.
- **Voice archetype library v1** — 8 starter SOULs.
- **First 10 white-glove customers.**

### 10.4 Long-term

- **Multi-character scaffolding.** One operator running 3-5 characters from a single dashboard.
- **Cross-character tooling.** Shared skill library, shared moderation infra, shared C2PA cert management.
- **Acquirer path.** Natural fits: character IP holders (studios, publishers), creator agencies, meme-economy platforms.

---

## Appendix A: File paths (locked)

| What | Path |
|---|---|
| Project root | `/Users/hammer/Desktop/Claude/kira/` |
| Production LoRA | `models/kira_v1/kira_v1_flux2dev_fine_step2500_PRODUCTION.safetensors` |
| Training config | `ai-toolkit/config/kira_v1_flux2_fine.yaml` |
| Modal entrypoint | `ai-toolkit/run_modal.py` |
| Inference pipeline | `scripts/pipeline/produce.py` |
| Linter (local) | `~/.claude/skills/kira-prompting/scripts/check.py` |
| Linter (VPS) | `~/.hermes/skills/kira/gen-image/scripts/check.py` |
| SOUL | `~/.hermes/SOUL.md` (on VPS) |
| Hermes skills | `~/.hermes/skills/kira/` |
| Provenance repo | `~/Desktop/Claude/kira-provenance/` (private) |
| Web app | `site/` (Next.js 14 on Vercel) |
| Brand bible | `docs/brand/index.html` |
| This doc | `docs/STACK.md` |

## Appendix B: Cost table (per artifact)

| Artifact | Cost | Wall time |
|---|---|---|
| LoRA training run (50 images, 2500 steps) | ~$28 | ~90 min |
| Image generation (candid, fal, 1344×1728) | ~$0.08 | ~10 sec |
| Image generation (selfie, fal, 896×1152) | ~$0.035 | ~8 sec |
| Topaz 2x upres | ~$0.08 | ~6 sec |
| Kling i2v 8-sec silent | ~$0.90 | ~100 sec |
| Kling i2v 8-sec with dialogue | ~$1.35 | ~100 sec |
| Whisper caption pass | ~$0.01 | ~5 sec |
| C2PA sign | $0 | <1 sec |
| Single X reply (Grok draft + voice-check) | ~$0.002 | ~3 sec |

## Appendix C: Glossary

- **LoRA** — Low-Rank Adaptation, a technique for fine-tuning diffusion models with ~100-500 MB output instead of the full model
- **Trigger word** — a unique token baked into LoRA weights that must appear in every inference prompt to activate the character
- **Triple prefix** — repeating the trigger word 3x at the start of a prompt; used for modes where the face is small in frame
- **SOUL.md** — the file containing a character's voice + lore + rules, loaded into every LLM turn
- **C2PA** — Coalition for Content Provenance and Authenticity; the W3C-adjacent standard for embedded content provenance manifests
- **Hermes** — self-hostable agent runtime from Nous Research that we use for Kira's brain
- **Kling v3 Pro i2v** — image-to-video model on fal.ai; the single video engine in our stack
- **Phase C** — the autonomous-reply-grind stage of Kira's deployment (currently staged, Day 7 activation)
- **Phase D** — the self-build stage where Kira can author her own skills under review gate (future)
