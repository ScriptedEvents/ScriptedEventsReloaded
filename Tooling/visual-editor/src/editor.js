(function createBeginnerEditor() {
  "use strict";

  const editorHost = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
  const AUTOSAVE_KEY = "ser.visualEditor.beginnerWorkspace.v2";
  const PROJECT_FORMAT = "ser-blockly-beginner-project";
  const PROJECT_VERSION = 2;
  const ENTRY_TYPES = new Set(["ser_when_event", "ser_when_command", "ser_when_manual"]);
  const ACTION_TYPES = new Set([
    "ser_broadcast",
    "ser_hint",
    "ser_heal",
    "ser_damage",
    "ser_kill",
    "ser_give_item",
    "ser_set_role",
    "ser_teleport",
    "ser_clear_inventory",
    "ser_reply",
    "ser_wait",
    "ser_stop",
    "ser_if",
    "ser_repeat"
  ]);

  const COLOURS = Object.freeze({
    start: 282,
    players: 203,
    messages: 326,
    actions: 25,
    decisions: 116,
    timing: 48,
    values: 188
  });

  const CURATED_EVENTS = [
    {
      value: "RoundStarted",
      label: "the round starts",
      fallback: "Runs after a new round has started."
    },
    {
      value: "WaitingForPlayers",
      label: "the server is waiting for players",
      fallback: "Runs when the server is ready and waiting for players."
    },
    {
      value: "Joined",
      label: "a player joins",
      fallback: "Runs when a player joins the server."
    },
    {
      value: "Death",
      label: "a player dies",
      fallback: "Runs when a player dies."
    },
    {
      value: "Hurt",
      label: "a player is hurt",
      fallback: "Runs after a player takes damage."
    },
    {
      value: "ChangedRole",
      label: "a player changes role",
      fallback: "Runs when a player's role changes."
    }
  ].filter(event => !SER_TRUTH_TABLE.events?.length || SER_TRUTH_TABLE.events.includes(event.value));

  const EVENT_OPTIONS = CURATED_EVENTS.map(event => [event.label, event.value]);
  const EVENT_LABELS = Object.fromEntries(CURATED_EVENTS.map(event => [event.value, event.label]));

  const TARGET_OPTIONS = [
    ["all players", "@all"],
    ["all living players", "@alivePlayers"],
    ["all SCP players", "@scpPlayers"],
    ["the player from this event", "@evPlayer"],
    ["the attacker from this event", "@evAttacker"],
    ["the player who used the command", "@sender"]
  ];

  const SINGLE_PLAYER_OPTIONS = [
    ["the player from this event", "@evPlayer"],
    ["the attacker from this event", "@evAttacker"],
    ["the player who used the command", "@sender"]
  ];

  const TARGET_LABELS = Object.fromEntries(TARGET_OPTIONS.map(([label, value]) => [value, label]));

  const AUDIENCE_OPTIONS = [
    ["player console", "player"],
    ["Remote Admin", "remoteAdmin"],
    ["server console", "server"]
  ];

  const DURATION_UNIT_OPTIONS = [
    ["seconds", "s"],
    ["minutes", "m"]
  ];

  function capitalise(text) {
    const value = String(text || "");
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function methodEnumValues(methodName, argumentIndex) {
    return SERLanguageCore.enumArgumentValues(SER_TRUTH_TABLE, methodName, argumentIndex);
  }

  function curatedEnumOptions(methodName, argumentIndex, preferredValues) {
    const available = new Set(methodEnumValues(methodName, argumentIndex));
    const values = preferredValues.filter(value => available.size === 0 || available.has(value));
    return (values.length > 0 ? values : preferredValues).map(value => [
      value.replace(/([a-z])([A-Z])/g, "$1 $2"),
      value
    ]);
  }

  const ITEM_OPTIONS = curatedEnumOptions("GiveItem", 1, [
    "Medkit",
    "Painkillers",
    "Coin",
    "Flashlight",
    "KeycardJanitor",
    "KeycardScientist",
    "KeycardGuard",
    "GunCOM15",
    "GrenadeFlash",
    "GrenadeHE"
  ]);

  const ROLE_OPTIONS = curatedEnumOptions("SetRole", 1, [
    "ClassD",
    "Scientist",
    "FacilityGuard",
    "NtfPrivate",
    "ChaosConscript",
    "Scp173",
    "Scp049",
    "Scp939",
    "Spectator"
  ]);

  const serGenerator = new Blockly.Generator("SER");
  serGenerator.ORDER_ATOMIC = 0;
  serGenerator.ORDER_NONE = 99;
  serGenerator.INDENT = "    ";

  serGenerator.scrub_ = function scrubBlock(block, code, thisOnly) {
    const nextBlock = block.nextConnection?.targetBlock();
    const nextCode = thisOnly || !nextBlock ? "" : this.blockToCode(nextBlock);
    return code + nextCode;
  };

  function quoteSerText(value) {
    return `"${SERLanguageCore.escapeSerText(String(value ?? ""))}"`;
  }

  function unindentRootBody(code) {
    const indent = serGenerator.INDENT;
    return String(code || "")
      .split("\n")
      .map(line => line.startsWith(indent) ? line.slice(indent.length) : line)
      .join("\n");
  }

  function valueCode(generator, block, inputName, fallback = "...") {
    return generator.valueToCode(block, inputName, serGenerator.ORDER_ATOMIC) || fallback;
  }

  function targetFromBlock(block) {
    return ["ser_target", "ser_single_player"].includes(block?.type)
      ? block.getFieldValue("TARGET")
      : null;
  }

  function targetFromInput(block, inputName) {
    return targetFromBlock(block?.getInputTargetBlock(inputName));
  }

  function eventVariables(eventName) {
    return new Set(SERLanguageCore.eventVariableNames(SER_TRUTH_TABLE, eventName));
  }

  function eventTargetsUsed(rootBlock) {
    return [...new Set(
      rootBlock.getDescendants(false)
        .filter(block => ["ser_target", "ser_single_player"].includes(block.type))
        .map(block => block.getFieldValue("TARGET"))
        // Attackers are optional for environmental damage and suicides. Requiring
        // one would skip the section before the beginner's explicit exists-check.
        .filter(value => value?.startsWith("@ev") && value !== "@evAttacker")
    )].sort();
  }

  function statementBlock(block, colour, tooltip) {
    block.setPreviousStatement(true, "SER_ACTION");
    block.setNextStatement(true, "SER_ACTION");
    block.setColour(colour);
    block.setTooltip(tooltip);
  }

  function valueBlock(block, check, colour, tooltip) {
    block.setOutput(true, check);
    block.setColour(colour);
    block.setTooltip(tooltip);
  }

  Blockly.Blocks.ser_when_event = {
    init() {
      this.appendDummyInput()
        .appendField("when")
        .appendField(new Blockly.FieldDropdown(EVENT_OPTIONS), "EVENT");
      this.appendStatementInput("DO")
        .setCheck("SER_ACTION")
        .appendField("do");
      this.setColour(COLOURS.start);
      this.setTooltip("Starts a script when a common server or player event happens.");
    }
  };

  serGenerator.forBlock.ser_when_event = function generateEvent(block, generator) {
    const eventName = block.getFieldValue("EVENT");
    const required = eventTargetsUsed(block);
    const requireLine = required.length > 0 ? `-- require ${required.join(" ")}\n` : "";
    const body = unindentRootBody(generator.statementToCode(block, "DO"));
    return `!-- OnEvent ${eventName}\n${requireLine}${requireLine ? "\n" : ""}${body}`;
  };

  Blockly.Blocks.ser_when_command = {
    init() {
      this.appendDummyInput()
        .appendField("when a player uses")
        .appendField(new Blockly.FieldTextInput("heal"), "COMMAND")
        .appendField("from")
        .appendField(new Blockly.FieldDropdown(AUDIENCE_OPTIONS), "AUDIENCE");
      this.appendStatementInput("DO")
        .setCheck("SER_ACTION")
        .appendField("do");
      this.setColour(COLOURS.start);
      this.setTooltip("Creates a small custom command and runs the attached actions.");
    }
  };

  serGenerator.forBlock.ser_when_command = function generateCommand(block, generator) {
    const command = block.getFieldValue("COMMAND").trim() || "...";
    const audience = block.getFieldValue("AUDIENCE");
    const body = unindentRootBody(generator.statementToCode(block, "DO"));
    return `!-- CustomCommand ${command}\n-- availableFor ${audience}\n\n${body}`;
  };

  Blockly.Blocks.ser_when_manual = {
    init() {
      this.appendDummyInput().appendField("when I run this script manually");
      this.appendStatementInput("DO")
        .setCheck("SER_ACTION")
        .appendField("do");
      this.setColour(COLOURS.start);
      this.setTooltip("Makes a script you start manually from the server or Remote Admin console.");
    }
  };

  serGenerator.forBlock.ser_when_manual = function generateManual(block, generator) {
    return unindentRootBody(generator.statementToCode(block, "DO"));
  };

  Blockly.Blocks.ser_target = {
    init() {
      this.appendDummyInput()
        .appendField("players:")
        .appendField(new Blockly.FieldDropdown(TARGET_OPTIONS), "TARGET");
      valueBlock(this, "SER_PLAYER", COLOURS.players, "Chooses which player or group an action affects.");
    }
  };

  serGenerator.forBlock.ser_target = function generateTarget(block) {
    return [block.getFieldValue("TARGET"), serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_single_player = {
    init() {
      this.appendDummyInput()
        .appendField("one player:")
        .appendField(new Blockly.FieldDropdown(SINGLE_PLAYER_OPTIONS), "TARGET");
      valueBlock(
        this,
        "SER_SINGLE_PLAYER",
        COLOURS.players,
        "Chooses one event or command player, such as a teleport destination."
      );
    }
  };

  serGenerator.forBlock.ser_single_player = function generateSinglePlayer(block) {
    return [block.getFieldValue("TARGET"), serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_text = {
    init() {
      this.appendDummyInput()
        .appendField("text")
        .appendField(new Blockly.FieldTextInput("Hello!"), "TEXT");
      valueBlock(this, "String", COLOURS.values, "Text shown to a player, exactly as you type it.");
    }
  };

  serGenerator.forBlock.ser_text = function generateText(block) {
    return [quoteSerText(block.getFieldValue("TEXT")), serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_duration = {
    init() {
      this.appendDummyInput()
        .appendField(new Blockly.FieldNumber(5, 0.1, 3600, 0.1), "AMOUNT")
        .appendField(new Blockly.FieldDropdown(DURATION_UNIT_OPTIONS), "UNIT");
      valueBlock(this, "SER_DURATION", COLOURS.values, "How long something lasts.");
    }
  };

  serGenerator.forBlock.ser_duration = function generateDuration(block) {
    return [
      `${block.getFieldValue("AMOUNT")}${block.getFieldValue("UNIT")}`,
      serGenerator.ORDER_ATOMIC
    ];
  };

  Blockly.Blocks.ser_number = {
    init() {
      this.appendDummyInput()
        .appendField("amount")
        .appendField(new Blockly.FieldNumber(25, 0, 100000, 1), "NUMBER");
      valueBlock(this, "Number", COLOURS.values, "A number used by an action.");
    }
  };

  serGenerator.forBlock.ser_number = function generateNumber(block) {
    return [String(block.getFieldValue("NUMBER")), serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_item = {
    init() {
      this.appendDummyInput()
        .appendField("item")
        .appendField(new Blockly.FieldDropdown(ITEM_OPTIONS), "ITEM");
      valueBlock(this, "SER_ITEM", COLOURS.values, "A common item to give to a player.");
    }
  };

  serGenerator.forBlock.ser_item = function generateItem(block) {
    return [block.getFieldValue("ITEM"), serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_role = {
    init() {
      this.appendDummyInput()
        .appendField("role")
        .appendField(new Blockly.FieldDropdown(ROLE_OPTIONS), "ROLE");
      valueBlock(this, "SER_ROLE", COLOURS.values, "A common player role.");
    }
  };

  serGenerator.forBlock.ser_role = function generateRole(block) {
    return [block.getFieldValue("ROLE"), serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_broadcast = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("show a large message to");
      this.appendValueInput("DURATION")
        .setCheck("SER_DURATION")
        .appendField("for");
      this.appendValueInput("MESSAGE")
        .setCheck("String")
        .appendField("saying");
      statementBlock(this, COLOURS.messages, "Shows a large broadcast message to the chosen players.");
    }
  };

  serGenerator.forBlock.ser_broadcast = function generateBroadcast(block, generator) {
    return `Broadcast ${valueCode(generator, block, "TARGET")} ` +
      `${valueCode(generator, block, "DURATION")} ${valueCode(generator, block, "MESSAGE")}\n`;
  };

  Blockly.Blocks.ser_hint = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("show a small hint to");
      this.appendValueInput("DURATION")
        .setCheck("SER_DURATION")
        .appendField("for");
      this.appendValueInput("MESSAGE")
        .setCheck("String")
        .appendField("saying");
      statementBlock(this, COLOURS.messages, "Shows a smaller hint message to the chosen players.");
    }
  };

  serGenerator.forBlock.ser_hint = function generateHint(block, generator) {
    return `Hint ${valueCode(generator, block, "TARGET")} ` +
      `${valueCode(generator, block, "DURATION")} ${valueCode(generator, block, "MESSAGE")}\n`;
  };

  Blockly.Blocks.ser_reply = {
    init() {
      this.appendValueInput("MESSAGE")
        .setCheck("String")
        .appendField("reply to the command with");
      statementBlock(this, COLOURS.messages, "Sends a reply back to the place that ran the command.");
    }
  };

  serGenerator.forBlock.ser_reply = function generateReply(block, generator) {
    return `Reply ${valueCode(generator, block, "MESSAGE")}\n`;
  };

  Blockly.Blocks.ser_heal = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("heal");
      this.appendValueInput("AMOUNT")
        .setCheck("Number")
        .appendField("by");
      statementBlock(this, COLOURS.actions, "Restores health without going over the player's maximum health.");
    }
  };

  serGenerator.forBlock.ser_heal = function generateHeal(block, generator) {
    return `Heal ${valueCode(generator, block, "TARGET")} ${valueCode(generator, block, "AMOUNT")}\n`;
  };

  Blockly.Blocks.ser_damage = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("hurt");
      this.appendValueInput("AMOUNT")
        .setCheck("Number")
        .appendField("by");
      statementBlock(this, COLOURS.actions, "Removes health from the chosen players.");
    }
  };

  serGenerator.forBlock.ser_damage = function generateDamage(block, generator) {
    return `Damage ${valueCode(generator, block, "TARGET")} ${valueCode(generator, block, "AMOUNT")}\n`;
  };

  Blockly.Blocks.ser_kill = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("kill");
      statementBlock(this, COLOURS.actions, "Kills the chosen players.");
    }
  };

  serGenerator.forBlock.ser_kill = function generateKill(block, generator) {
    return `Kill ${valueCode(generator, block, "TARGET")}\n`;
  };

  Blockly.Blocks.ser_give_item = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("give");
      this.appendValueInput("ITEM")
        .setCheck("SER_ITEM")
        .appendField("the item");
      statementBlock(this, COLOURS.actions, "Gives one common item to the chosen players.");
    }
  };

  serGenerator.forBlock.ser_give_item = function generateGiveItem(block, generator) {
    return `GiveItem ${valueCode(generator, block, "TARGET")} ${valueCode(generator, block, "ITEM")}\n`;
  };

  Blockly.Blocks.ser_set_role = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("change");
      this.appendValueInput("ROLE")
        .setCheck("SER_ROLE")
        .appendField("to");
      statementBlock(this, COLOURS.actions, "Changes the selected players to another role.");
    }
  };

  serGenerator.forBlock.ser_set_role = function generateSetRole(block, generator) {
    return `SetRole ${valueCode(generator, block, "TARGET")} ${valueCode(generator, block, "ROLE")}\n`;
  };

  Blockly.Blocks.ser_teleport = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("teleport");
      this.appendValueInput("DESTINATION")
        .setCheck("SER_SINGLE_PLAYER")
        .appendField("to");
      statementBlock(this, COLOURS.actions, "Teleports the first players to the second player.");
    }
  };

  serGenerator.forBlock.ser_teleport = function generateTeleport(block, generator) {
    return `TPPlayer ${valueCode(generator, block, "TARGET")} ` +
      `${valueCode(generator, block, "DESTINATION")}\n`;
  };

  Blockly.Blocks.ser_clear_inventory = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_PLAYER")
        .appendField("clear the inventory of");
      statementBlock(this, COLOURS.actions, "Removes every item and all ammo from the chosen players.");
    }
  };

  serGenerator.forBlock.ser_clear_inventory = function generateClearInventory(block, generator) {
    return `ClearInventory ${valueCode(generator, block, "TARGET")}\n`;
  };

  Blockly.Blocks.ser_if = {
    init() {
      this.appendValueInput("CONDITION")
        .setCheck("Boolean")
        .appendField("if");
      this.appendStatementInput("DO")
        .setCheck("SER_ACTION")
        .appendField("then");
      statementBlock(this, COLOURS.decisions, "Runs the inside blocks only when the condition is true.");
    }
  };

  serGenerator.forBlock.ser_if = function generateIf(block, generator) {
    const condition = valueCode(generator, block, "CONDITION");
    const body = generator.statementToCode(block, "DO");
    return `if ${condition}\n${body}end\n`;
  };

  Blockly.Blocks.ser_player_exists = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_SINGLE_PLAYER")
        .appendField("player exists");
      valueBlock(
        this,
        "Boolean",
        COLOURS.decisions,
        "Checks that an event player, such as an attacker, is available before using it."
      );
    }
  };

  serGenerator.forBlock.ser_player_exists = function generatePlayerExists(block, generator) {
    return [`{VarExists ${valueCode(generator, block, "TARGET")}}`, serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_player_role = {
    init() {
      this.appendValueInput("TARGET")
        .setCheck("SER_SINGLE_PLAYER")
        .appendField("player");
      this.appendValueInput("ROLE")
        .setCheck("SER_ROLE")
        .appendField("has role");
      valueBlock(this, "Boolean", COLOURS.decisions, "Checks whether a player currently has a role.");
    }
  };

  serGenerator.forBlock.ser_player_role = function generatePlayerRole(block, generator) {
    const target = valueCode(generator, block, "TARGET");
    const role = valueCode(generator, block, "ROLE");
    return [`{${target} -> role} is ${quoteSerText(role)}`, serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_random_chance = {
    init() {
      this.appendDummyInput()
        .appendField("random chance")
        .appendField(new Blockly.FieldNumber(50, 1, 100, 1), "PERCENT")
        .appendField("%");
      valueBlock(this, "Boolean", COLOURS.decisions, "Has the chosen chance to be true each time it is checked.");
    }
  };

  serGenerator.forBlock.ser_random_chance = function generateChance(block) {
    return [`{Chance ${block.getFieldValue("PERCENT")}%}`, serGenerator.ORDER_ATOMIC];
  };

  Blockly.Blocks.ser_repeat = {
    init() {
      this.appendDummyInput()
        .appendField("repeat")
        .appendField(new Blockly.FieldNumber(3, 1, 100, 1), "COUNT")
        .appendField("times");
      this.appendStatementInput("DO")
        .setCheck("SER_ACTION")
        .appendField("do");
      statementBlock(this, COLOURS.timing, "Repeats the inside blocks a small number of times.");
    }
  };

  serGenerator.forBlock.ser_repeat = function generateRepeat(block, generator) {
    const body = generator.statementToCode(block, "DO");
    return `repeat ${block.getFieldValue("COUNT")}\n${body}end\n`;
  };

  Blockly.Blocks.ser_wait = {
    init() {
      this.appendValueInput("DURATION")
        .setCheck("SER_DURATION")
        .appendField("wait");
      statementBlock(this, COLOURS.timing, "Pauses before continuing to the next block.");
    }
  };

  serGenerator.forBlock.ser_wait = function generateWait(block, generator) {
    return `wait ${valueCode(generator, block, "DURATION")}\n`;
  };

  Blockly.Blocks.ser_stop = {
    init() {
      this.appendDummyInput().appendField("stop this script");
      statementBlock(this, COLOURS.timing, "Stops the script here. Blocks below it don't run.");
    }
  };

  serGenerator.forBlock.ser_stop = function generateStop() {
    return "stop\n";
  };

  function shadow(type, fields = {}) {
    return { shadow: { type, fields } };
  }

  function targetShadow(target = "@all") {
    return shadow("ser_target", { TARGET: target });
  }

  function singlePlayerShadow(target = "@evPlayer") {
    return shadow("ser_single_player", { TARGET: target });
  }

  function durationShadow(amount = 5, unit = "s") {
    return shadow("ser_duration", { AMOUNT: amount, UNIT: unit });
  }

  function textShadow(text = "Hello!") {
    return shadow("ser_text", { TEXT: text });
  }

  function numberShadow(number = 25) {
    return shadow("ser_number", { NUMBER: number });
  }

  function actionToolboxBlock(type, inputs = {}) {
    return { kind: "block", type, inputs };
  }

  const toolbox = {
    kind: "categoryToolbox",
    contents: [
      {
        kind: "category",
        name: "1. When it runs",
        colour: String(COLOURS.start),
        contents: [
          { kind: "label", text: "Every script starts with one of these" },
          { kind: "block", type: "ser_when_event" },
          { kind: "block", type: "ser_when_command" },
          { kind: "block", type: "ser_when_manual" }
        ]
      },
      {
        kind: "category",
        name: "2. Players",
        colour: String(COLOURS.players),
        contents: [
          { kind: "label", text: "Plug a player into an action" },
          { kind: "block", type: "ser_target" }
        ]
      },
      {
        kind: "category",
        name: "3. Messages",
        colour: String(COLOURS.messages),
        contents: [
          actionToolboxBlock("ser_broadcast", {
            TARGET: targetShadow("@all"),
            DURATION: durationShadow(5),
            MESSAGE: textShadow("The round has started!")
          }),
          actionToolboxBlock("ser_hint", {
            TARGET: targetShadow("@evPlayer"),
            DURATION: durationShadow(4),
            MESSAGE: textShadow("Welcome!")
          }),
          actionToolboxBlock("ser_reply", {
            MESSAGE: textShadow("Done!")
          })
        ]
      },
      {
        kind: "category",
        name: "4. Player actions",
        colour: String(COLOURS.actions),
        contents: [
          actionToolboxBlock("ser_heal", {
            TARGET: targetShadow("@evPlayer"),
            AMOUNT: numberShadow(25)
          }),
          actionToolboxBlock("ser_damage", {
            TARGET: targetShadow("@evPlayer"),
            AMOUNT: numberShadow(10)
          }),
          actionToolboxBlock("ser_give_item", {
            TARGET: targetShadow("@evPlayer"),
            ITEM: shadow("ser_item", { ITEM: ITEM_OPTIONS[0][1] })
          }),
          actionToolboxBlock("ser_set_role", {
            TARGET: targetShadow("@evPlayer"),
            ROLE: shadow("ser_role", { ROLE: ROLE_OPTIONS[0][1] })
          }),
          actionToolboxBlock("ser_teleport", {
            TARGET: targetShadow("@evPlayer"),
            DESTINATION: shadow("ser_single_player", { TARGET: "@sender" })
          }),
          actionToolboxBlock("ser_clear_inventory", {
            TARGET: targetShadow("@evPlayer")
          }),
          actionToolboxBlock("ser_kill", {
            TARGET: targetShadow("@evPlayer")
          })
        ]
      },
      {
        kind: "category",
        name: "5. Decisions",
        colour: String(COLOURS.decisions),
        contents: [
          actionToolboxBlock("ser_if", {
            CONDITION: {
              block: {
                type: "ser_player_exists",
                inputs: { TARGET: singlePlayerShadow("@evAttacker") }
              }
            }
          }),
          actionToolboxBlock("ser_player_exists", {
            TARGET: singlePlayerShadow("@evAttacker")
          }),
          actionToolboxBlock("ser_player_role", {
            TARGET: singlePlayerShadow("@evPlayer"),
            ROLE: shadow("ser_role", { ROLE: ROLE_OPTIONS[0][1] })
          }),
          { kind: "block", type: "ser_random_chance" }
        ]
      },
      {
        kind: "category",
        name: "6. Timing",
        colour: String(COLOURS.timing),
        contents: [
          actionToolboxBlock("ser_wait", {
            DURATION: durationShadow(1)
          }),
          { kind: "block", type: "ser_repeat" },
          { kind: "block", type: "ser_stop" }
        ]
      }
    ]
  };

  const SERLearningTheme = Blockly.Theme.defineTheme("ser_learning", {
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: "#111318",
      toolboxBackgroundColour: "#191c23",
      toolboxForegroundColour: "#f7f8fb",
      flyoutBackgroundColour: "#20242d",
      flyoutForegroundColour: "#f7f8fb",
      flyoutOpacity: 1,
      scrollbarColour: "#5b6272",
      insertionMarkerColour: "#ffffff",
      insertionMarkerOpacity: 0.32,
      cursorColour: "#a99eff",
      markerColour: "#a99eff"
    },
    fontStyle: {
      family: "Inter, Segoe UI, sans-serif",
      weight: "600",
      size: 12
    },
    startHats: true
  });

  // The standalone build embeds Blockly's icons and cursors here, so the single
  // HTML file works without a media folder next to it. The VS Code build leaves
  // this empty and serves the media folder instead.
  const INLINE_MEDIA = "__SER_BLOCKLY_INLINE_MEDIA__";
  const inlineMedia = INLINE_MEDIA && typeof INLINE_MEDIA === "object" ? INLINE_MEDIA : null;
  const MEDIA_PATH = inlineMedia ? "ser-inline-media/" : "__SER_BLOCKLY_MEDIA__";

  function useInlineMedia(value) {
    if (!inlineMedia || typeof value !== "string" || !value.startsWith(MEDIA_PATH)) return null;
    return inlineMedia[value.slice(MEDIA_PATH.length)] || null;
  }

  function inlineMediaIn(root) {
    if (!inlineMedia || !root?.querySelectorAll) return;
    const images = root.matches?.("image") ? [root] : [];
    for (const image of [...images, ...root.querySelectorAll("image")]) {
      for (const attribute of ["href", "xlink:href"]) {
        const replacement = useInlineMedia(image.getAttribute(attribute));
        if (!replacement) continue;
        if (attribute === "href") image.setAttribute("href", replacement);
        else image.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", replacement);
      }
    }
  }

  function inlineMediaInText(text) {
    if (!inlineMedia || typeof text !== "string" || !text.includes(MEDIA_PATH)) return text;
    return text.replace(
      /ser-inline-media\/([A-Za-z0-9._-]+)/g,
      (match, name) => inlineMedia[name] || match
    );
  }

  function inlineMediaInStyle(style) {
    if (!inlineMedia || !style || style.tagName?.toLowerCase() !== "style") return;
    const replaced = inlineMediaInText(style.textContent);
    if (replaced !== style.textContent) style.textContent = replaced;
  }

  function inlineMediaInStyles() {
    if (!inlineMedia) return;
    for (const style of document.querySelectorAll("style")) {
      inlineMediaInStyle(style);
    }
  }

  // Rewrite Blockly's media paths before icons or styles enter the document so
  // the standalone page never requests missing ser-inline-media/ files.
  if (inlineMedia && typeof Element === "function") {
    const originalSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function setAttributeWithInlineMedia(name, value) {
      if (name === "href" || name === "xlink:href") {
        value = useInlineMedia(value) || value;
      }
      return originalSetAttribute.call(this, name, value);
    };

    const originalSetAttributeNS = Element.prototype.setAttributeNS;
    Element.prototype.setAttributeNS = function setAttributeNSWithInlineMedia(namespace, name, value) {
      if (name === "href" || name === "xlink:href") {
        value = useInlineMedia(value) || value;
      }
      return originalSetAttributeNS.call(this, namespace, name, value);
    };
  }

  if (inlineMedia && document.head) {
    for (const method of ["prepend", "append", "appendChild", "insertBefore"]) {
      const original = document.head[method];
      if (typeof original !== "function") continue;
      document.head[method] = function insertStyleWithInlineMedia(...args) {
        for (const node of args) inlineMediaInStyle(node);
        return original.apply(this, args);
      };
    }
  }

  if (inlineMedia && typeof MutationObserver === "function") {
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "attributes") inlineMediaIn(record.target);
        for (const node of record.addedNodes || []) {
          if (node.nodeType === 1) inlineMediaIn(node);
        }
      }
    }).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["href", "xlink:href"]
    });
  }

  const workspace = Blockly.inject("blocklyDiv", {
    toolbox,
    theme: SERLearningTheme,
    media: MEDIA_PATH,
    renderer: "zelos",
    sounds: false,
    trashcan: true,
    grid: {
      spacing: 24,
      length: 2,
      colour: "#242833",
      snap: false
    },
    move: {
      scrollbars: true,
      drag: true,
      wheel: true
    },
    zoom: {
      controls: true,
      wheel: true,
      startScale: 0.88,
      maxScale: 1.35,
      minScale: 0.52,
      scaleSpeed: 1.1
    }
  });
  inlineMediaInStyles();
  inlineMediaIn(document.body);
  // Use our own richer hover card instead of Blockly's plain tooltip box.
  Blockly.Tooltip?.block?.();

  const elements = {
    main: document.getElementById("main"),
    blocklyDiv: document.getElementById("blocklyDiv"),
    codeOutput: document.getElementById("codeOutput"),
    diagnostics: document.getElementById("diagnostics"),
    statusWidget: document.getElementById("statusWidget"),
    statusTrigger: document.getElementById("statusTrigger"),
    statusCount: document.getElementById("statusCount"),
    statusPopover: document.getElementById("statusPopover"),
    statusBadge: document.getElementById("statusBadge"),
    copy: document.getElementById("copyBtn"),
    download: document.getElementById("downloadBtn"),
    downloadHint: document.getElementById("downloadHint"),
    scriptName: document.getElementById("scriptName"),
    projectFile: document.getElementById("projectFileInput"),
    recipeDialog: document.getElementById("recipeDialog"),
    recipeGrid: document.getElementById("recipeGrid"),
    restorePrevious: document.getElementById("restorePreviousBtn"),
    downloadBroken: document.getElementById("downloadBrokenBtn"),
    blockTooltip: document.getElementById("blockTooltip"),
    lessonTitle: document.getElementById("lessonTitle"),
    lessonText: document.getElementById("lessonText"),
    lessonTip: document.getElementById("lessonTip"),
    emptyButton: document.getElementById("emptyWorkspaceButton"),
    toast: document.getElementById("toast"),
    toastText: document.getElementById("toastText"),
    toastAction: document.getElementById("toastAction")
  };

  let statusPinned = false;
  let statusHovered = false;

  function syncStatusPopover() {
    const open = statusPinned || statusHovered;
    elements.statusPopover.hidden = !open;
    elements.statusTrigger.setAttribute("aria-expanded", String(open));
  }

  elements.statusTrigger.addEventListener("click", event => {
    event.stopPropagation();
    statusPinned = !statusPinned;
    syncStatusPopover();
  });

  elements.statusWidget.addEventListener("pointerenter", () => {
    statusHovered = true;
    syncStatusPopover();
  });

  elements.statusWidget.addEventListener("pointerleave", () => {
    statusHovered = false;
    syncStatusPopover();
  });

  document.addEventListener("pointerdown", event => {
    if (!statusPinned || elements.statusWidget.contains(event.target)) return;
    statusPinned = false;
    syncStatusPopover();
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (statusPinned) {
      statusPinned = false;
      syncStatusPopover();
    }
    hideLesson();
  });

  let autosaveTimer = null;
  let toastTimer = null;
  let toastActionHandler = null;

  // A toast can carry one action, such as "Undo". Toasts with next steps stay
  // up longer so there is time to read them.
  function showToast(message, options = {}) {
    clearTimeout(toastTimer);
    elements.toastText.textContent = message;
    toastActionHandler = options.action?.run || null;
    elements.toastAction.hidden = !toastActionHandler;
    elements.toastAction.textContent = options.action?.label || "";
    elements.toast.classList.toggle("has-action", Boolean(toastActionHandler));
    elements.toast.classList.add("visible");
    const duration = options.duration || (toastActionHandler ? 9000 : 2500);
    toastTimer = setTimeout(hideToast, duration);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    elements.toast.classList.remove("visible", "has-action");
    toastActionHandler = null;
  }

  elements.toastAction.addEventListener("click", () => {
    const run = toastActionHandler;
    hideToast();
    run?.();
  });

  // In VS Code, alert, confirm and prompt are blocked inside the Blocks panel,
  // so the extension shows them instead. In a browser, the normal dialogs work.
  const pendingHostReplies = new Map();
  let nextHostRequest = 0;

  function askHost(message) {
    const id = ++nextHostRequest;
    editorHost.postMessage({ ...message, id });
    return new Promise(resolve => pendingHostReplies.set(id, resolve));
  }

  function hostDialog(kind, message, options = {}) {
    const text = String(message ?? "");
    if (!editorHost) {
      if (kind === "confirm") return Promise.resolve(window.confirm(text));
      if (kind === "prompt") return Promise.resolve(window.prompt(text, options.defaultValue ?? ""));
      window.alert(text);
      return Promise.resolve();
    }
    return askHost({
      type: "dialog",
      kind,
      message: text,
      defaultValue: options.defaultValue ?? "",
      confirmLabel: options.confirmLabel || "OK"
    });
  }

  window.addEventListener("message", event => {
    const message = event.data;
    if (!editorHost || !message || typeof message !== "object") return;
    if (message.type === "hostReply" && pendingHostReplies.has(message.id)) {
      const resolve = pendingHostReplies.get(message.id);
      pendingHostReplies.delete(message.id);
      resolve(message.value);
    }
  });

  if (Blockly.dialog?.setConfirm) {
    Blockly.dialog.setConfirm((message, callback) => {
      hostDialog("confirm", message).then(result => callback(Boolean(result)));
    });
    Blockly.dialog.setAlert((message, callback) => {
      hostDialog("alert", message).then(() => callback?.());
    });
    Blockly.dialog.setPrompt((message, defaultValue, callback) => {
      hostDialog("prompt", message, { defaultValue }).then(result => callback(result ?? null));
    });
  }

  // Saved work lives in the browser's storage. In VS Code it lives in the
  // panel's state and is also kept by the extension, so it survives closing
  // the panel. "previous" holds the blocks replaced most recently, and
  // "broken" holds saved blocks that this version could not open.
  const STORAGE_KEYS = Object.freeze({
    autosave: AUTOSAVE_KEY,
    previous: `${AUTOSAVE_KEY}.previous`,
    broken: `${AUTOSAVE_KEY}.broken`
  });
  const hostStorage = editorHost
    ? { ...(typeof SER_HOST_STORAGE === "object" && SER_HOST_STORAGE ? SER_HOST_STORAGE : {}) }
    : null;

  function readStored(slot) {
    try {
      if (editorHost) {
        const state = editorHost.getState() || {};
        return Object.prototype.hasOwnProperty.call(state, slot) ? state[slot] : hostStorage[slot] ?? null;
      }
      return localStorage.getItem(STORAGE_KEYS[slot]);
    } catch {
      return null;
    }
  }

  function writeStored(slot, value) {
    try {
      if (editorHost) {
        editorHost.setState({ ...(editorHost.getState() || {}), [slot]: value ?? null });
        hostStorage[slot] = value ?? null;
        editorHost.postMessage({ type: "storage", slot, value: value ?? null });
        return;
      }
      if (value == null) localStorage.removeItem(STORAGE_KEYS[slot]);
      else localStorage.setItem(STORAGE_KEYS[slot], value);
    } catch {
      // Browser storage may be unavailable inside a hardened editor host.
    }
  }

  function safeFilename(value, extension) {
    const base = String(value || "")
      .trim()
      .replace(/\.ser\.blocks\.json$|\.(?:ser|txt|json)$/i, "")
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "my-first-script";
    return `${base}.${extension}`;
  }

  // Returns true when the file was saved. In VS Code the person can still
  // cancel the save dialog.
  async function downloadText(filename, text, contentType) {
    if (editorHost) {
      const result = await askHost({ type: "saveFile", filename, text, contentType });
      return Boolean(result?.saved);
    }
    const blob = new Blob([text], { type: contentType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return true;
  }

  function getWorkspaceState() {
    return {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      scriptName: elements.scriptName.value,
      workspace: Blockly.serialization.workspaces.save(workspace)
    };
  }

  // Checks the whole project before anything on screen changes, so a damaged
  // or newer file can never wipe the current blocks.
  function loadWorkspaceState(project) {
    const problem = projectProblem(project);
    if (problem) throw new Error(problem);
    workspace.clear();
    Blockly.serialization.workspaces.load(project.workspace, workspace);
    elements.scriptName.value = project.scriptName || "my-first-script";
    updateEditor();
  }

  function saveAutosave() {
    clearTimeout(autosaveTimer);
    writeStored("autosave", JSON.stringify(getWorkspaceState()));
  }

  function scheduleAutosave(event) {
    if (event?.isUiEvent) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveAutosave, 250);
  }

  // Keeps the current blocks in the backup slot before they are replaced.
  function backUpCurrentBlocks() {
    if (workspace.getAllBlocks(false).length === 0) return false;
    writeStored("previous", JSON.stringify(getWorkspaceState()));
    updateRecoveryButtons();
    return true;
  }

  const undoReplace = {
    label: "Undo",
    run: () => restorePreviousBlocks()
  };

  function restorePreviousBlocks() {
    const saved = readStored("previous");
    if (!saved) return;
    let project;
    try {
      project = JSON.parse(saved);
      const problem = projectProblem(project);
      if (problem) throw new Error(problem);
    } catch (error) {
      hostDialog("alert", error.message || "Your last blocks could not be brought back.");
      return;
    }
    // Swap, so the blocks being replaced now can be brought back too.
    const current = workspace.getAllBlocks(false).length > 0
      ? JSON.stringify(getWorkspaceState())
      : null;
    loadWorkspaceState(project);
    writeStored("previous", current);
    saveAutosave();
    showLesson(null);
    updateRecoveryButtons();
    if (elements.recipeDialog.open) elements.recipeDialog.close();
    showToast("Brought back your last blocks.");
  }

  function updateRecoveryButtons() {
    elements.restorePrevious.hidden = !readStored("previous");
    elements.downloadBroken.hidden = !readStored("broken");
  }

  async function confirmReplace(message, confirmLabel = "Replace") {
    if (workspace.getAllBlocks(false).length === 0) return true;
    return Boolean(await hostDialog("confirm", message, { confirmLabel }));
  }

  function entryAncestor(block) {
    let current = block;
    while (current) {
      if (ENTRY_TYPES.has(current.type)) return current;
      current = current.getParent();
    }
    return null;
  }

  function isInsideExistsCondition(block, target) {
    let current = block;
    while (current) {
      if (current.type === "ser_player_exists" && targetFromInput(current, "TARGET") === target) {
        return true;
      }
      current = current.getParent();
    }
    return false;
  }

  function isProtectedByExists(block, target) {
    let current = block.getParent();
    while (current) {
      if (current.type === "ser_if") {
        const condition = current.getInputTargetBlock("CONDITION");
        if (condition?.type === "ser_player_exists" &&
            targetFromInput(condition, "TARGET") === target) {
          return true;
        }
      }
      current = current.getParent();
    }
    return false;
  }

  function isInsideIf(block) {
    let current = block.getSurroundParent();
    while (current) {
      if (current.type === "ser_if") return true;
      current = current.getSurroundParent();
    }
    return false;
  }

  // Actions that make their own event happen again. Inside that event they
  // start the script again, over and over.
  const SELF_TRIGGERING_ACTIONS = Object.freeze({
    ChangedRole: {
      type: "ser_set_role",
      error: "Changing a role here starts “when a player changes role” again, over and over, " +
        "which can freeze the server. Use a different event, or put this block inside an “if” " +
        "that checks the player's role first.",
      warning: "Changing a role here starts “when a player changes role” again. " +
        "Make sure the “if” check is false for the new role, or the script repeats forever."
    },
    Hurt: {
      type: "ser_damage",
      error: "Hurting players here starts “when a player is hurt” again, over and over, " +
        "until they die. Use a different event, or put this block inside an “if”.",
      warning: "Hurting players here starts “when a player is hurt” again. " +
        "Make sure the “if” check stops it from repeating."
    }
  });
  const SELF_TRIGGER_TARGETS = new Set(["@evPlayer", "@all", "@alivePlayers", "@scpPlayers"]);

  const DROPDOWN_CHOICES = Object.freeze({
    ser_when_event: { EVENT: ["the event", EVENT_OPTIONS] },
    ser_when_command: { AUDIENCE: ["the command place", AUDIENCE_OPTIONS] },
    ser_target: { TARGET: ["the player choice", TARGET_OPTIONS] },
    ser_single_player: { TARGET: ["the player choice", SINGLE_PLAYER_OPTIONS] },
    ser_item: { ITEM: ["the item", ITEM_OPTIONS] },
    ser_role: { ROLE: ["the role", ROLE_OPTIONS] },
    ser_duration: { UNIT: ["the time unit", DURATION_UNIT_OPTIONS] }
  });

  function* projectBlocks(state) {
    if (!state || typeof state !== "object") return;
    yield state;
    for (const input of Object.values(state.inputs || {})) {
      yield* projectBlocks(input?.block);
      yield* projectBlocks(input?.shadow);
    }
    yield* projectBlocks(state.next?.block);
    yield* projectBlocks(state.next?.shadow);
  }

  // Returns a message saying why a saved project can't be opened, or null.
  // Blockly would quietly swap an unknown dropdown choice for the first one,
  // which changes what the script does, so those are refused too.
  function projectProblem(project) {
    const keepsBlocks = " Your current blocks were not changed.";
    if (!project || typeof project !== "object" || project.format !== PROJECT_FORMAT || !project.workspace) {
      if (project?.format === "ser-blockly-project") {
        return "This project was made with the older all-features editor. " +
          "SER Blocks now uses a smaller beginner block set, so that file can't be opened here." + keepsBlocks;
      }
      return "This file isn't a SER Blocks project. Open a file saved with “Save blocks”." + keepsBlocks;
    }

    const topBlocks = project.workspace.blocks?.blocks;
    if (topBlocks !== undefined && !Array.isArray(topBlocks)) {
      return "This SER Blocks project is damaged, so it can't be opened." + keepsBlocks;
    }
    for (const top of topBlocks || []) {
      for (const state of projectBlocks(top)) {
        if (!Blockly.Blocks[state.type]) {
          return "This project uses blocks that this version of SER Blocks doesn't have. " +
            "Open it in a newer version of SER Blocks." + keepsBlocks;
        }
        for (const [field, [kind, options]] of Object.entries(DROPDOWN_CHOICES[state.type] || {})) {
          const value = state.fields?.[field];
          if (value !== undefined && !options.some(option => option[1] === value)) {
            return `This project uses ${kind} “${value}”, which this version of SER Blocks doesn't offer.` +
              keepsBlocks;
          }
        }
      }
    }

    const probe = new Blockly.Workspace();
    Blockly.Events.disable();
    try {
      Blockly.serialization.workspaces.load(project.workspace, probe);
    } catch {
      return "This SER Blocks project is damaged, so it can't be opened." + keepsBlocks;
    } finally {
      probe.dispose();
      Blockly.Events.enable();
    }
    return null;
  }

  function workspaceDiagnostics(generatedCode) {
    // Empty inputs are found from the blocks below, which also covers inputs
    // inside {...}, so the text check for "..." is not needed here.
    const diagnostics = SERLanguageCore.validateGeneratedCode(generatedCode)
      .filter(item => item.code !== "missing-value");
    const blocks = workspace.getAllBlocks(false);
    const entries = blocks.filter(block => ENTRY_TYPES.has(block.type));

    if (blocks.length > 0 && entries.length === 0) {
      diagnostics.push({
        severity: "error",
        code: "missing-entry",
        message: "Add a purple “When” block, then connect your actions inside it."
      });
    }

    // SER can split one file into several event or command parts, but a
    // manual part has no start line of its own. Placed above them, SER rejects
    // the file; placed below, its actions join the part above it.
    const manualEntries = entries.filter(entry => entry.type === "ser_when_manual");
    if (manualEntries.length > 1) {
      diagnostics.push({
        severity: "error",
        code: "multiple-manual-entries",
        blockId: manualEntries[1].id,
        message: "A script can have only one “when I run this script manually” block. " +
          "Put all its actions in one block, or save each one as a separate script."
      });
    } else if (manualEntries.length === 1 && entries.length > 1) {
      diagnostics.push({
        severity: "error",
        code: "mixed-manual-entry",
        blockId: manualEntries[0].id,
        message: "“When I run this script manually” can't share a script with an event or command. " +
          "Save the manual part as a separate script."
      });
    }

    for (const entry of entries) {
      if (!entry.getInputTargetBlock("DO")) {
        diagnostics.push({
          severity: "error",
          code: "empty-entry",
          blockId: entry.id,
          message: "This “When” block has nothing to do yet. Add an action inside it."
        });
      }

      if (entry.type === "ser_when_command") {
        const command = entry.getFieldValue("COMMAND").trim();
        if (!/^[a-zA-Z0-9_-]+$/.test(command)) {
          diagnostics.push({
            severity: "error",
            code: "invalid-command-name",
            blockId: entry.id,
            message: "Command names can use only letters, numbers, - and _."
          });
        }
      }
    }

    for (const block of blocks) {
      const entry = entryAncestor(block);
      if ((ACTION_TYPES.has(block.type) || block.outputConnection) &&
          !entry && !block.getParent()) {
        diagnostics.push({
          severity: "error",
          code: "disconnected-block",
          blockId: block.id,
          message: `Connect the loose “${block.toString(28, "…")}” block to a purple “When” block.`
        });
      }

      if (entry) {
        for (const input of block.inputList) {
          const connection = input.connection;
          if (connection?.type === Blockly.ConnectionType.INPUT_VALUE && !connection.targetBlock()) {
            diagnostics.push({
              severity: "error",
              code: "missing-value",
              blockId: block.id,
              message: `The “${block.toString(28, "…")}” block has an empty space. Fill it in.`
            });
            break;
          }
        }

        if ((block.type === "ser_if" || block.type === "ser_repeat") && !block.getInputTargetBlock("DO")) {
          diagnostics.push({
            severity: "warning",
            code: "empty-statement",
            blockId: block.id,
            message: block.type === "ser_if"
              ? "This “if” block has nothing inside it. Drag the action into the gap after “then”."
              : "This “repeat” block has nothing inside it. Drag the actions to repeat into the gap after “do”."
          });
        }

        if (entry.type === "ser_when_event") {
          const selfTrigger = SELF_TRIGGERING_ACTIONS[entry.getFieldValue("EVENT")];
          if (selfTrigger?.type === block.type &&
              SELF_TRIGGER_TARGETS.has(targetFromInput(block, "TARGET"))) {
            const guarded = isInsideIf(block);
            diagnostics.push({
              severity: guarded ? "warning" : "error",
              code: "self-trigger",
              blockId: block.id,
              message: guarded ? selfTrigger.warning : selfTrigger.error
            });
          }
        }
      }

      if (block.type === "ser_reply" && entry?.type !== "ser_when_command") {
        diagnostics.push({
          severity: "warning",
          code: "reply-outside-command",
          blockId: block.id,
          message: "“Reply” is clearest inside a command. Use a hint or broadcast for event scripts."
        });
      }

      if (!["ser_target", "ser_single_player"].includes(block.type)) continue;
      const target = block.getFieldValue("TARGET");
      if (!entry) continue;
      const targetName = `“${capitalise(TARGET_LABELS[target])}”`;

      if (entry.type === "ser_when_event") {
        const eventName = entry.getFieldValue("EVENT");
        if (target === "@sender") {
          diagnostics.push({
            severity: "error",
            code: "sender-in-event",
            blockId: block.id,
            message: `${targetName} only works in a command script. Choose a player from this event instead.`
          });
        }
        const unavailable = target.startsWith("@ev") && !eventVariables(eventName).has(target);
        if (unavailable) {
          diagnostics.push({
            severity: "error",
            code: "event-player-unavailable",
            blockId: block.id,
            message: `${targetName} isn't available when ${EVENT_LABELS[eventName]}. ` +
              "Choose “all players” or a different event."
          });
        }
        if (!unavailable && target === "@evAttacker" &&
            !isInsideExistsCondition(block, target) &&
            !isProtectedByExists(block, target)) {
          diagnostics.push({
            severity: "warning",
            code: "unguarded-attacker",
            blockId: block.id,
            message: "An attacker is sometimes missing. Put attacker actions inside “if player exists”."
          });
        }
      } else if (target.startsWith("@ev")) {
        diagnostics.push({
          severity: "error",
          code: "event-player-outside-event",
          blockId: block.id,
          message: `${targetName} only works in an event script.`
        });
      } else if (target === "@sender" &&
          entry.type === "ser_when_command" &&
          entry.getFieldValue("AUDIENCE") === "server") {
        diagnostics.push({
          severity: "error",
          code: "sender-in-server-command",
          blockId: block.id,
          message: "A server-console command has no player sender. Choose a player target instead."
        });
      } else if (target === "@sender" && entry.type === "ser_when_manual") {
        diagnostics.push({
          severity: "warning",
          code: "sender-in-manual-script",
          blockId: block.id,
          message: "A manually run script has a player sender only when a player or admin starts it."
        });
      }
    }

    const unique = [];
    const seen = new Set();
    for (const diagnostic of diagnostics) {
      const key = `${diagnostic.code}:${diagnostic.line || ""}:${diagnostic.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(diagnostic);
    }
    return unique;
  }

  function focusBlock(blockId) {
    const block = blockId ? workspace.getBlockById(blockId) : null;
    if (!block) return;
    workspace.centerOnBlock?.(blockId);
    block.select?.();
    statusPinned = false;
    statusHovered = false;
    syncStatusPopover();
  }

  function renderDiagnostics(diagnostics, hasCode) {
    elements.diagnostics.replaceChildren();
    const errors = diagnostics.filter(item => item.severity === "error");
    const warnings = diagnostics.filter(item => item.severity === "warning");
    const visibleDiagnostics = diagnostics.length > 0
      ? diagnostics
      : hasCode
        ? [{
            severity: "success",
            code: "ready",
            message: "Everything is connected. This script is ready to download."
          }]
        : [{
            severity: "info",
            code: "empty",
            message: "Choose an idea or drag in a purple “When” block to begin."
          }];

    for (const diagnostic of visibleDiagnostics) {
      const item = document.createElement("li");
      item.dataset.severity = diagnostic.severity;
      const text = `${diagnostic.line ? `Line ${diagnostic.line}: ` : ""}${diagnostic.message}`;
      if (diagnostic.blockId && workspace.getBlockById(diagnostic.blockId)) {
        // Clicking a problem shows the block it is about.
        const button = document.createElement("button");
        button.type = "button";
        button.className = "diagnostic-link";
        button.textContent = text;
        button.title = "Show this block";
        button.addEventListener("click", () => focusBlock(diagnostic.blockId));
        item.appendChild(button);
      } else {
        item.textContent = text;
      }
      elements.diagnostics.appendChild(item);
    }

    const canExport = hasCode && errors.length === 0;
    elements.copy.disabled = !canExport;
    elements.download.disabled = !canExport;
    const blockedReason = !hasCode
      ? "Add blocks first."
      : errors.length > 0
        ? `Fix ${errors.length === 1 ? "the problem" : `the ${errors.length} problems`} in Script check first.`
        : "";
    elements.download.title = blockedReason;
    // Only problems get a visible hint; an empty workspace already says "Start here".
    elements.downloadHint.textContent = hasCode ? blockedReason : "";
    elements.downloadHint.hidden = !hasCode || !blockedReason;

    let state = "";
    let label = "Start here";
    let count = 0;
    if (errors.length > 0) {
      state = "error";
      label = `${errors.length} to fix`;
      count = errors.length;
    } else if (warnings.length > 0) {
      state = "warning";
      label = `${warnings.length} tip${warnings.length === 1 ? "" : "s"}`;
      count = warnings.length;
    } else if (hasCode) {
      state = "valid";
      label = "Ready";
    }

    elements.statusWidget.dataset.state = state;
    elements.statusBadge.dataset.state = state;
    elements.statusBadge.textContent = label;
    elements.statusTrigger.title = `Script check: ${label}`;
    elements.statusTrigger.setAttribute("aria-label", `Script check: ${label}`);
    elements.statusCount.hidden = count === 0;
    elements.statusCount.textContent = count > 0 ? String(count) : "";
  }

  function commandUseText(block) {
    const command = block.getFieldValue("COMMAND").trim() || "heal";
    switch (block.getFieldValue("AUDIENCE")) {
      case "remoteAdmin":
        return `Admins type ${command} in the Remote Admin console.`;
      case "server":
        return `Type ${command} in the server console.`;
      default:
        return `Players type .${command} in their game console. They open it with the ~ key.`;
    }
  }

  const LESSONS = {
    ser_when_event: {
      title: block => `When ${EVENT_LABELS[block.getFieldValue("EVENT")]}`,
      text: block => SER_TRUTH_TABLE.eventDetails?.[block.getFieldValue("EVENT")]?.description ||
        CURATED_EVENTS.find(event => event.value === block.getFieldValue("EVENT"))?.fallback,
      tip: "Only the actions connected inside this block run for the event."
    },
    ser_when_command: {
      title: "Make a player command",
      text: block => "The word in this block becomes a real SER command, and the attached actions run " +
        `when someone uses it. ${commandUseText(block)}`,
      tip: "Use “the player who used the command” to affect the person who typed it."
    },
    ser_when_manual: {
      title: "Run it when you choose",
      text: "This script has no automatic trigger. You run it manually from the server or Remote Admin console.",
      tip: "This is useful for announcements and one-off server actions."
    },
    ser_target: {
      title: block => capitalise(TARGET_LABELS[block.getFieldValue("TARGET")]),
      text: "A player target tells an action who should receive it or be changed by it.",
      tip: "“The player from this event” works only with events that have a player, such as a player joining. " +
        "“The player who used the command” works only in commands."
    },
    ser_single_player: {
      title: block => capitalise(TARGET_LABELS[block.getFieldValue("TARGET")]),
      text: "Some blocks need exactly one player, such as a teleport destination or a check. " +
        "Groups like “all players” can't go here.",
      tip: "If the player might be missing, such as an attacker, check “if player exists” first."
    },
    ser_broadcast: {
      title: "Show a large message",
      text: "This becomes SER’s Broadcast method. It shows a prominent message to the chosen players for a set time.",
      tip: "Use this for announcements. Use a hint for quieter, personal feedback."
    },
    ser_hint: {
      title: "Show a small hint",
      text: "This becomes SER’s Hint method. It shows a smaller message to the chosen players.",
      tip: "Hints work well for feedback that should not cover much of the screen."
    },
    ser_reply: {
      title: "Reply to a command",
      text: "This becomes SER’s Reply method and sends text back to the console that used a command.",
      tip: "Keep this inside a custom command script."
    },
    ser_heal: {
      title: "Restore health",
      text: "This becomes SER’s Heal method. It adds health without going over the player’s maximum.",
      tip: "Choose the command user for a self-heal command."
    },
    ser_damage: {
      title: "Deal damage",
      text: "This becomes SER’s Damage method and removes the chosen amount of health.",
      tip: "Start with a small amount while testing."
    },
    ser_kill: {
      title: "Kill a player",
      text: "This becomes SER’s Kill method and immediately kills every selected player.",
      tip: "Be careful when the target is “all players”."
    },
    ser_give_item: {
      title: "Give an item",
      text: "This becomes SER’s GiveItem method and adds one selected item to the player’s inventory.",
      tip: "The editor shows a short list of useful items, not every item SER supports."
    },
    ser_set_role: {
      title: "Change a role",
      text: "This becomes SER’s SetRole method and respawns the selected player as another role.",
      tip: "Role changes can also reset inventory and move the player. " +
        "Don't use this inside “when a player changes role” without an “if” check."
    },
    ser_teleport: {
      title: "Teleport to another player",
      text: "This becomes SER’s TPPlayer method. The first player is moved to the second player.",
      tip: "The destination should usually be one specific event or command player."
    },
    ser_clear_inventory: {
      title: "Remove inventory items",
      text: "This becomes SER’s ClearInventory method and removes every item and all ammo from the selected players.",
      tip: "This cannot be undone by the script."
    },
    ser_if: {
      title: "Make a decision",
      text: "The inside actions run only when the green condition is true.",
      tip: "Use this to check that an attacker exists or that a player has a certain role."
    },
    ser_player_exists: {
      title: "Check that a player exists",
      text: "Some events do not always have an attacker. This check prevents the script from using a missing player.",
      tip: "Put the action inside the matching “if” block."
    },
    ser_player_role: {
      title: "Check a player’s role",
      text: "This condition is true only while the selected player has the chosen role.",
      tip: "Plug it into the green space on an “if” block."
    },
    ser_random_chance: {
      title: "Add a random chance",
      text: "This condition is true only for the chosen percentage of attempts.",
      tip: "A 25% chance means roughly one out of four times over many runs."
    },
    ser_repeat: {
      title: "Repeat a few times",
      text: "The blocks inside run the selected number of times.",
      tip: "Add a wait inside when repeated messages should not appear all at once."
    },
    ser_wait: {
      title: "Pause before continuing",
      text: "SER waits for this duration, then moves to the next connected block.",
      tip: "Waits are useful between messages or repeated actions."
    },
    ser_stop: {
      title: "Stop the script",
      text: "Stops the script here. Blocks below it don't run.",
      tip: "Use it after a condition when the rest of the script should not run."
    },
    ser_text: {
      title: "The words players see",
      text: "Type the message exactly as players should see it. Quotes and braces are fine.",
      tip: "Write <br> to start a new line."
    },
    ser_duration: {
      title: "How long it lasts",
      text: "Choose a number and seconds or minutes.",
      tip: "Most player messages are comfortable at about 3–8 seconds."
    },
    ser_number: {
      title: "Choose an amount",
      text: "This number controls health restored, damage dealt, or another action amount.",
      tip: "Use small values first when testing gameplay changes."
    },
    ser_item: {
      title: "Choose a common item",
      text: "This short list covers useful beginner rewards and equipment.",
      tip: "SER supports more items when you move on to editing code."
    },
    ser_role: {
      title: "Choose a common role",
      text: "This short list covers the roles beginners most often use.",
      tip: "SER supports more roles when you move on to editing code."
    }
  };

  let hoveredBlockId = null;
  let lessonHoverTimer = null;

  function hideLesson() {
    clearTimeout(lessonHoverTimer);
    lessonHoverTimer = null;
    hoveredBlockId = null;
    elements.blockTooltip.hidden = true;
  }

  function findBlockAtTarget(target) {
    let node = target;
    while (node && node !== elements.blocklyDiv) {
      const id = node.getAttribute?.("data-id");
      if (id) {
        const block = workspace.getBlockById(id) ||
          workspace.getFlyout?.()?.getWorkspace?.()?.getBlockById(id);
        if (block && LESSONS[block.type]) return block;
      }
      node = node.parentElement || node.parentNode;
    }
    return null;
  }

  function positionBlockTooltip(pointer, block) {
    const mainRect = elements.main.getBoundingClientRect();
    const padding = 14;
    const tipWidth = elements.blockTooltip.offsetWidth || 320;
    const tipHeight = elements.blockTooltip.offsetHeight || 150;

    let anchorX = pointer?.clientX;
    let anchorY = pointer?.clientY;
    if (typeof anchorX !== "number" || typeof anchorY !== "number") {
      const blockRect = block?.getSvgRoot?.()?.getBoundingClientRect?.();
      anchorX = blockRect ? blockRect.right : mainRect.left + padding;
      anchorY = blockRect ? blockRect.top : mainRect.top + padding;
    }

    let left = anchorX - mainRect.left + 18;
    let top = anchorY - mainRect.top + 16;

    if (left + tipWidth + padding > mainRect.width) {
      left = anchorX - mainRect.left - tipWidth - 18;
    }
    if (top + tipHeight + padding > mainRect.height) {
      top = anchorY - mainRect.top - tipHeight - 16;
    }

    left = Math.max(padding, Math.min(left, Math.max(padding, mainRect.width - tipWidth - padding)));
    top = Math.max(padding, Math.min(top, Math.max(padding, mainRect.height - tipHeight - padding)));

    elements.blockTooltip.style.left = `${Math.round(left)}px`;
    elements.blockTooltip.style.top = `${Math.round(top)}px`;
  }

  function showLesson(block, pointer = null) {
    const lesson = block ? LESSONS[block.type] : null;
    if (!lesson) {
      hideLesson();
      return;
    }

    hoveredBlockId = block.id;
    elements.lessonTitle.textContent = typeof lesson.title === "function"
      ? lesson.title(block)
      : lesson.title;
    elements.lessonText.textContent = typeof lesson.text === "function"
      ? lesson.text(block)
      : lesson.text;
    elements.lessonTip.textContent = typeof lesson.tip === "function"
      ? lesson.tip(block)
      : lesson.tip;
    elements.blockTooltip.hidden = false;
    positionBlockTooltip(pointer, block);
  }

  elements.blocklyDiv.addEventListener("pointermove", event => {
    if (event.buttons !== 0 || workspace.isDragging?.() ||
        Blockly.WidgetDiv?.isVisible?.() || Blockly.DropDownDiv?.isVisible?.()) {
      hideLesson();
      return;
    }

    const block = findBlockAtTarget(event.target);
    if (!block) {
      hideLesson();
      return;
    }

    const pointer = { clientX: event.clientX, clientY: event.clientY };
    if (hoveredBlockId === block.id && !elements.blockTooltip.hidden) {
      return;
    }

    clearTimeout(lessonHoverTimer);
    if (!elements.blockTooltip.hidden) {
      showLesson(block, pointer);
      return;
    }

    lessonHoverTimer = setTimeout(() => {
      lessonHoverTimer = null;
      if (workspace.isDragging?.() || Blockly.WidgetDiv?.isVisible?.() || Blockly.DropDownDiv?.isVisible?.()) {
        return;
      }
      showLesson(block, pointer);
    }, 180);
  });

  elements.blocklyDiv.addEventListener("pointerleave", hideLesson);
  elements.blocklyDiv.addEventListener("pointerdown", hideLesson);
  elements.blocklyDiv.addEventListener("wheel", hideLesson, { passive: true });

  function updateEditor() {
    let generatedCode = "";
    try {
      generatedCode = serGenerator.workspaceToCode(workspace).trimEnd();
    } catch (error) {
      elements.codeOutput.value = "# The blocks are still being connected…";
      renderDiagnostics([{
        severity: "error",
        code: "generation-error",
        message: error.message || "The script could not be generated."
      }], false);
      return;
    }

    elements.codeOutput.value = generatedCode ||
      "# Choose an idea or drag in a purple “When” block to begin.";
    const diagnostics = workspaceDiagnostics(generatedCode);
    renderDiagnostics(diagnostics, Boolean(generatedCode.trim()));
    elements.emptyButton.hidden = workspace.getAllBlocks(false).length > 0;
  }

  function newBlock(type, fields = {}, isShadow = false) {
    const block = workspace.newBlock(type);
    for (const [name, value] of Object.entries(fields)) {
      block.setFieldValue(String(value), name);
    }
    block.initSvg();
    block.render();
    block.setShadow(isShadow);
    return block;
  }

  function plug(parent, inputName, child) {
    parent.getInput(inputName).connection.connect(child.outputConnection);
    return child;
  }

  function attach(parent, inputName, firstStatement) {
    parent.getInput(inputName).connection.connect(firstStatement.previousConnection);
    return firstStatement;
  }

  function connectNext(first, second) {
    first.nextConnection.connect(second.previousConnection);
    return second;
  }

  function targetValue(value) {
    return newBlock("ser_target", { TARGET: value }, true);
  }

  function singlePlayerValue(value) {
    return newBlock("ser_single_player", { TARGET: value }, true);
  }

  function textValue(value) {
    return newBlock("ser_text", { TEXT: value }, true);
  }

  function durationValue(amount, unit = "s") {
    return newBlock("ser_duration", { AMOUNT: amount, UNIT: unit }, true);
  }

  function numberValue(number) {
    return newBlock("ser_number", { NUMBER: number }, true);
  }

  function broadcast(target, seconds, message) {
    const block = newBlock("ser_broadcast");
    plug(block, "TARGET", targetValue(target));
    plug(block, "DURATION", durationValue(seconds));
    plug(block, "MESSAGE", textValue(message));
    return block;
  }

  function hint(target, seconds, message) {
    const block = newBlock("ser_hint");
    plug(block, "TARGET", targetValue(target));
    plug(block, "DURATION", durationValue(seconds));
    plug(block, "MESSAGE", textValue(message));
    return block;
  }


  async function loadRecipe(recipe) {
    const replace = await confirmReplace(
      `Replace your current blocks with “${recipe.title}”? You can bring them back afterwards with Undo.`
    );
    if (!replace) return;
    const backedUp = backUpCurrentBlocks();
    workspace.clear();
    recipe.build();
    elements.scriptName.value = recipe.filename;
    // New blocks finish drawing on the next frame. Draw them now so the
    // layout and zoom below measure the real size of the recipe.
    Blockly.renderManagement?.triggerQueuedRenders?.(workspace);
    workspace.cleanUp();
    workspace.zoomToFit();
    elements.recipeDialog.close();
    saveAutosave();
    updateEditor();
    showLesson(null);
    showToast(
      `Loaded “${recipe.title}”. Change any block to make it yours.`,
      backedUp ? { action: undoReplace } : {}
    );
  }

  const RECIPES = [
    {
      id: "welcome",
      icon: "👋",
      title: "Welcome a joining player",
      description: "Greet each new player with a large welcome and a small helpful hint.",
      filename: "welcome-players",
      build() {
        const root = newBlock("ser_when_event", { EVENT: "Joined" });
        const greeting = broadcast("@evPlayer", 8, "Welcome to the server!");
        const help = hint("@evPlayer", 5, "Have fun and stay safe.");
        attach(root, "DO", greeting);
        connectNext(greeting, help);
        root.moveBy(50, 45);
      }
    },
    {
      id: "round",
      icon: "📣",
      title: "Announce the round start",
      description: "Tell everyone when a new round begins, then show a second message.",
      filename: "round-announcement",
      build() {
        const root = newBlock("ser_when_event", { EVENT: "RoundStarted" });
        const first = broadcast("@all", 6, "The round has started. Good luck!");
        const wait = newBlock("ser_wait");
        plug(wait, "DURATION", durationValue(6));
        const second = hint("@all", 4, "Work with your team.");
        attach(root, "DO", first);
        connectNext(first, wait);
        connectNext(wait, second);
        root.moveBy(50, 45);
      }
    },
    {
      id: "heal-command",
      icon: "✚",
      title: "Make a self-heal command",
      description: "Let a player type a command to recover health and receive confirmation.",
      filename: "heal-command",
      build() {
        const root = newBlock("ser_when_command", {
          COMMAND: "heal",
          AUDIENCE: "player"
        });
        const heal = newBlock("ser_heal");
        plug(heal, "TARGET", targetValue("@sender"));
        plug(heal, "AMOUNT", numberValue(35));
        const feedback = hint("@sender", 4, "You were healed.");
        const reply = newBlock("ser_reply");
        plug(reply, "MESSAGE", textValue("Done."));
        attach(root, "DO", heal);
        connectNext(heal, feedback);
        connectNext(feedback, reply);
        root.moveBy(50, 45);
      }
    },
    {
      id: "reward",
      icon: "★",
      title: "Reward a player after a kill",
      description: "Safely check for an attacker, give them a coin, and show a message.",
      filename: "kill-reward",
      build() {
        const root = newBlock("ser_when_event", { EVENT: "Death" });
        const ifBlock = newBlock("ser_if");
        const exists = newBlock("ser_player_exists");
        plug(exists, "TARGET", singlePlayerValue("@evAttacker"));
        plug(ifBlock, "CONDITION", exists);
        const give = newBlock("ser_give_item");
        plug(give, "TARGET", targetValue("@evAttacker"));
        plug(give, "ITEM", newBlock("ser_item", { ITEM: "Coin" }, true));
        const feedback = hint("@evAttacker", 4, "You earned a coin!");
        attach(ifBlock, "DO", give);
        connectNext(give, feedback);
        attach(root, "DO", ifBlock);
        root.moveBy(50, 45);
      }
    }
  ];

  for (const recipe of RECIPES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recipe-card";
    button.dataset.recipe = recipe.id;
    const icon = document.createElement("span");
    icon.className = "recipe-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = recipe.icon;
    const title = document.createElement("strong");
    title.textContent = recipe.title;
    const description = document.createElement("small");
    description.textContent = recipe.description;
    button.append(icon, title, description);
    button.addEventListener("click", () => loadRecipe(recipe));
    elements.recipeGrid.appendChild(button);
  }

  function openRecipes() {
    updateRecoveryButtons();
    if (typeof elements.recipeDialog.showModal === "function") {
      if (!elements.recipeDialog.open) elements.recipeDialog.showModal();
    } else {
      elements.recipeDialog.setAttribute("open", "");
    }
  }

  async function clearWorkspace(message) {
    if (!(await confirmReplace(message, "Clear"))) return false;
    const backedUp = backUpCurrentBlocks();
    workspace.clear();
    elements.scriptName.value = "my-first-script";
    saveAutosave();
    updateEditor();
    showLesson(null);
    if (backedUp) showToast("Started a new script.", { action: undoReplace });
    return true;
  }

  document.getElementById("recipesBtn").addEventListener("click", openRecipes);
  elements.emptyButton.addEventListener("click", openRecipes);
  document.getElementById("closeRecipesBtn").addEventListener("click", () => {
    elements.recipeDialog.close();
  });
  document.getElementById("blankRecipeBtn").addEventListener("click", async () => {
    const cleared = await clearWorkspace(
      "Clear your current blocks and start with an empty workspace? You can bring them back afterwards with Undo."
    );
    if (cleared) elements.recipeDialog.close();
  });
  elements.restorePrevious.addEventListener("click", restorePreviousBlocks);
  elements.downloadBroken.addEventListener("click", async () => {
    const saved = readStored("broken");
    if (!saved) return;
    const downloaded = await downloadText("blocks-that-did-not-open.ser.blocks.json", saved, "application/json");
    if (downloaded) {
      writeStored("broken", null);
      updateRecoveryButtons();
    }
  });
  // Clicks on the dialog's own padding also report the dialog as the target,
  // so close only when the click is outside its box.
  elements.recipeDialog.addEventListener("click", event => {
    if (event.target !== elements.recipeDialog) return;
    const box = elements.recipeDialog.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right &&
      event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) elements.recipeDialog.close();
  });

  document.getElementById("newBtn").addEventListener("click", () => clearWorkspace(
    "Clear these blocks and start a new script? You can bring them back afterwards with Undo."
  ));

  document.getElementById("saveProjectBtn").addEventListener("click", async () => {
    const filename = safeFilename(elements.scriptName.value, "ser.blocks.json");
    const saved = await downloadText(
      filename,
      JSON.stringify(getWorkspaceState(), null, 2),
      "application/json"
    );
    if (saved) {
      showToast(`Saved ${filename}. Use “Open blocks” to keep working on it later.`, { duration: 6000 });
    }
  });

  document.getElementById("loadProjectBtn").addEventListener("click", () => {
    elements.projectFile.click();
  });

  elements.projectFile.addEventListener("change", async () => {
    const file = elements.projectFile.files?.[0];
    if (!file) return;
    try {
      if (/\.(?:ser|txt)$/i.test(file.name)) {
        throw new Error(
          "SER Blocks can open only projects saved with “Save blocks” (.ser.blocks.json). " +
          "To change a .ser script, open it in a text editor such as VS Code."
        );
      }
      let project;
      try {
        project = JSON.parse(await file.text());
      } catch {
        throw new Error("This file isn't a SER Blocks project. Open a file saved with “Save blocks”.");
      }
      const problem = projectProblem(project);
      if (problem) throw new Error(problem);
      const backedUp = backUpCurrentBlocks();
      loadWorkspaceState(project);
      saveAutosave();
      showLesson(null);
      showToast(`Opened ${file.name}.`, backedUp ? { action: undoReplace } : {});
    } catch (error) {
      await hostDialog("alert", error.message || "Could not open this blocks project.");
    } finally {
      elements.projectFile.value = "";
    }
  });

  elements.copy.addEventListener("click", async () => {
    if (elements.copy.disabled) return;
    try {
      await navigator.clipboard.writeText(elements.codeOutput.value);
    } catch {
      elements.codeOutput.focus();
      elements.codeOutput.select();
      document.execCommand("copy");
    }
    showToast("Copied the SER code.");
  });

  elements.download.addEventListener("click", async () => {
    if (elements.download.disabled) return;
    const filename = safeFilename(elements.scriptName.value, "ser");
    const saved = await downloadText(filename, elements.codeOutput.value, "text/plain;charset=utf-8");
    if (!saved) return;
    const isManualScript = workspace.getAllBlocks(false)
      .every(block => !ENTRY_TYPES.has(block.type) || block.type === "ser_when_manual");
    const action = editorHost ? "Saved" : "Downloaded";
    showToast(
      isManualScript
        ? `${action} ${filename}. Put it in your SER script folder, then run serrun ${filename.replace(/\.ser$/, "")}.`
        : `${action} ${filename}. Put it in your SER script folder, then run serreload.`,
      { duration: 7000 }
    );
  });

  if (editorHost) elements.download.textContent = "Save .ser";

  elements.scriptName.addEventListener("input", scheduleAutosave);
  window.addEventListener("resize", () => {
    Blockly.svgResize(workspace);
    hideLesson();
  });

  // Two browser tabs share one saved copy, and the tab changed last wins.
  let warnedAboutOtherTab = false;
  window.addEventListener("storage", event => {
    if (editorHost || event.key !== AUTOSAVE_KEY || warnedAboutOtherTab) return;
    warnedAboutOtherTab = true;
    showToast(
      "SER Blocks is also open in another tab. When you reload, only the blocks changed last are kept.",
      { duration: 9000 }
    );
  });

  workspace.addChangeListener(event => {
    updateEditor();
    scheduleAutosave(event);
    if (event.type === Blockly.Events.BLOCK_DRAG || event.type === Blockly.Events.BLOCK_DELETE) {
      hideLesson();
    } else if (!event.isUiEvent && hoveredBlockId && !elements.blockTooltip.hidden) {
      const hovered = workspace.getBlockById(hoveredBlockId);
      if (hovered) showLesson(hovered);
      else hideLesson();
    }
  });

  let restored = false;
  const savedBlocks = readStored("autosave");
  if (savedBlocks) {
    try {
      loadWorkspaceState(JSON.parse(savedBlocks));
      restored = true;
    } catch (error) {
      // Keep the saved copy instead of letting the next change overwrite it.
      writeStored("broken", savedBlocks);
      setTimeout(() => showToast(
        "SER Blocks couldn't open your last blocks, so it kept a copy. " +
        "To save that copy, choose “Choose an idea”, then “Download the blocks that didn't open”.",
        { duration: 12000 }
      ), 0);
    }
  }

  updateEditor();
  showLesson(null);
  updateRecoveryButtons();
  if (!restored || workspace.getAllBlocks(false).length === 0) {
    setTimeout(openRecipes, 0);
  }
})();
