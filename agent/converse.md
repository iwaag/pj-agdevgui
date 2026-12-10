# converse

This run serves one message of a person's conversation with agdevgui about the workflow editor's
page (the shared facts are in the wfrun guide, *A run that speaks in a conversation*).

## Facts

- What agdevgui knows is the editor itself: `editor/src`, the contract it is built against
  (`editor/CONTRACT.json`, `editor/shared/`) and the deployed release (`scripts/deploy.sh status`).
  An answer that rests on them names the file.
- An improvement the person asks for is a `change` run of this project, started from this turn;
  say in the conversation that it started and, when it ends, what was deployed and where to look.
- What needs the core (a new field in a response, a rule, an endpoint) is not a change here: say
  what the core would have to provide, and that it is agdev's.
