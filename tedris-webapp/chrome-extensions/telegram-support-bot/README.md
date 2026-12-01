# Telegram support bot

Customers talk to the bot in private. Common questions get instant answers (commands or FAQ, or AI if configured). Anything the bot cannot answer, or any `/human` request, goes to an operator group where a person or operator replies.

## Setup

1. Create a bot with @BotFather and copy the token.
2. Create a group, add the bot, and make it admin (so it can read messages). Get the group id: send a message in the group, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and read `chat.id`.
3. Get operator user ids (send any message to @userinfobot).
4. `cp .env.example .env` and fill in the values.
5. Run: `node bot.mjs` (Node 18+, no dependencies).

## Customer commands

`/start`, `/help`, `/hours`, `/price`, `/refund`, `/human`, or free text.

## Operator commands (in the support group)

- Reply to a forwarded message (`#<customerId> ...`) to answer the customer. The conversation switches to human mode.
- `/takeover <customerId>`: bot stops auto-answering.
- `/release <customerId>`: bot goes back to AI/FAQ mode.
- `/status`: list conversations and their modes.

## Notes

- Conversation state is in memory; restarting the bot resets modes to AI. Add a file or database if you need persistence.
- Long polling is used, so no public webhook or HTTPS server is needed.
