# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + TypeScript + Tailwind, as specified in the brief. Persistence is an account-scoped `localStorage` journal plus authenticated, versioned Supabase household state (`public.menu_app_state`) with JSON export/import.

## Users

Дмитрий and Девушка cook together in Saint Petersburg. One cooking session each evening produces tonight's dinner and tomorrow's lunch. Дмитрий is cutting and needs high-protein portions; Девушка eats a smaller share of the same batch. The interface always names her «Девушка», never «Партнёрша».

## Product Purpose

«Меню на неделю» plans a week of dinners-plus-next-day lunches, keeps recipes inside a strict culinary rule set, tracks leftovers, builds a shopping list that subtracts what is already at home, and supports cooking with timers. Success is a usable week on a phone: generate, swap, shop, cook, and rate without leaving the kitchen flow.

## Positioning

The planner is built around one batch split 60/40 across two meals: Дмитрий receives 30% of the batch per meal and Девушка receives 20%. Recipes are limited to stovetop and multicooker, and forbidden ingredients are excluded from every recipe and substitution.

## Operating Context

Used on a phone in the evening while planning or cooking, and at the store while checking off the shopping list. Prices are approximate Saint Petersburg Lenta/Auchan baselines. Weekly grocery target is about 5 000 ₽.

## Capabilities and Constraints

- 41 main dishes and 27 salads, with recipe-specific ingredient substitutions that recalculate macros, iron, and the shopping list.
- Cookware is only pan, pot, and multicooker. No oven.
- Forbidden everywhere: pork, any onion, carrot that is not finely grated, lemon, cinnamon, yogurt or sour-cream sauces in multi-day dishes, greens other than spinach and dill, and liver or other offal.
- «Акцент на железо» is on by default: the week prefers beef, mussels, turkey thigh, buckwheat, and legumes, and pairs those dishes with vitamin C salads that have no brynza or feta.
- Portion views: Дмитрий 30%, Девушка 20%, full batch 100%.
- Dual ratings feed the generator. Busy days require cook time of 25 minutes or less.
- Open decision: the draft repository name is temporary until the user chooses a published name.

## Brand Commitments

Product name: «Меню на неделю». Language: Russian. Visual brief: warm editorial culinary look, light warm stone/ivory ground, deep green and terracotta accents, readable type, no dark SaaS styling. Mobile-first bottom navigation: Меню, Покупки, Остатки, База.

## Evidence on Hand

No photography, brand marks, or real purchase history. Recipe text, gram weights, and prices are authored planning data, not measured lab values. Prices are labeled as approximate.

## Product Principles

- Culinary rules are absolute: a convenient swap that breaks a forbidden ingredient is not offered.
- One batch, two meals, two people: every macro and shopping quantity traces back to the 30/20 split.
- Leftovers and budget change the plan, not the rules.
- Cooking mode stays readable at arm's length, with timers on the steps that need them.
- Both people's ratings matter; a dish either of them removed stays out of generation.

## Accessibility & Inclusion

Tap targets at least 44px. Body text must remain readable on a phone. Russian copy throughout.
