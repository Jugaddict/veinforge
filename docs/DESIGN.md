# DESIGN.md — Veinforge Design Lock (updated)

## Working title
Veinforge

## Design pillars
1. Playable loop from first spawn to first crafted bronze item
2. Real-world crafting rules that hold under testing (core alloys strict)
3. Rust-like movement feel (momentum, climbing, responsive physics)
4. Factory scale that can grow large (target 5k+ entities)
5. Satisfactory-inspired progression scaling, modular and expandable

## Core loop
Mine copper → smelt → alloy with tin under heat → bronze tool.  
Guided path in first 30 min; optional pure sandbox.  
The player bag tracks ores, metals, fuel, and owned tools. Crafts consume inputs only on success. Station heat comes from wood, charcoal, or coal, capped by the selected hearth. Mining checks the equipped tool against vein Mohs hardness.

## Movement model
Free-roam top-down / isometric plane with Rust-like momentum, acceleration, and drag. No platformer gravity or jump-as-primary locomotion. Climbing and surface interaction remain available.

## Crafting rules
Core alloys and smelting strict (copper + tin → bronze under heat; tool hardness checks; failures explain in game language). Other recipes simplified.  
Material properties drive valid combinations.  
Shop-floor feedback stays industrial and grounded: heat soak in °C, Mohs hardness, firebox fuel, edge chatter on harder ore, and unbonded melt when a charge will not take.

## Scale targets
2–10 players, modern desktop browser / mid-range PC, 5k+ entity factory target.

## Multiplayer model
Small co-op / PvP sessions, online-only (factories pause when empty — assumption).

## Platform / stack
Desktop browser, Phaser + Vite + TypeScript.

## Progression (Satisfactory-inspired, open for expansion)
- Tiered milestones that unlock new machines, logistics, and resource tiers.
- Early game: manual mining → basic smelting → first bronze tools.
- Mid game: automated belts, furnaces, component assembly.
- Later tiers (stubs for expansion): advanced alloys, power systems, large-scale logistics.
- Progression pace: meaningful unlock every 15–30 minutes of focused play in early game, slowing as complexity grows.
- All tiers and recipes data-driven so new content can be added without core engine changes.

## Settled decisions
Player count, factory scale ambition, crafting strictness, platform, first-session hook, team size, progression style.

## Out of scope for v1
Full offline factory ticking, mobile, large team features, high visual polish, complete late-game tiers.

## Assumptions (overrule if wrong)
- Factories pause when no players are online (chose smaller scope).
- No dedicated server required for v1 (browser multiplayer or local).
- Fall damage and full recoil simulation deferred unless specified.
- Progression uses modular data files for easy expansion.
