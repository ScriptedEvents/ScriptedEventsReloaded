using CommandSystem;
using LabApi.Features.Permissions;
using LabApi.Features.Wrappers;
using RemoteAdmin;
using SER.Code.Exceptions;
using SER.Code.Extensions;
using SER.Code.FlagSystem.Structures;
using SER.Code.Helpers;
using SER.Code.Helpers.ResultSystem;
using SER.Code.ScriptSystem;
using SER.Code.ScriptSystem.Structures;
using SER.Code.TokenSystem;
using SER.Code.TokenSystem.Tokens.Interfaces;
using SER.Code.TokenSystem.Tokens.ValueTokens;
using SER.Code.ValueSystem;
using SER.Code.VariableSystem.Variables;
using Console = GameCore.Console;

namespace SER.Code.FlagSystem.Flags;

[UsedImplicitly]
public class CustomCommandFlag : Flag, IMajorBehaviorFlag
{
    private readonly HashSet<ConsoleType> _boundConsoles = [];

    public override string Description =>
        """
        Creates a command and binds it to the script. When the command is ran, it executes the script. 

        Injects the following variables into the script:
        > @sender (the player who ran the command, NOT added when command is ran by the server console)
        > *command (reference to this 'CustomCommand', used for resetting cooldown)
        """;
    
    public override Argument? InlineArgument => new(
        "command name",
        "The name of the command to create",
        inlineArgs =>
        {
            switch (inlineArgs.Length)
            {
                case 0:
                    return "Command name is missing.";
                case > 1:
                    return "Command name can only be a single word, no whitespace allowed.";
            }
        
            var name = inlineArgs.First();
            if (name.Length == 0)
            {
                return "Command name is missing.";
            }

            if (name.Any(char.IsWhiteSpace))
            {
                return "Command name can only be a single word, no whitespace allowed.";
            }
        
            Command = new CustomCommand
            {
                Command = name
            };
        
            return true;
        },
        true,
        "!-- CustomCommand myban"
    );

    public override Argument[] Arguments =>
    [
        new(
            "availableFor",
            "Specifies from which console the command can be executed from. Accepts: " +
            Enum.GetNames(typeof(ConsoleType)).Without(nameof(ConsoleType.None)).JoinStrings(" or ") +
            ". Defaults to 'server' and 'remoteAdmin'.",
            AddConsoleType,
            false,
            "-- availableFor player remoteAdmin"
        ),
        new(
            "requireSender",
            "Makes sure that the @sender variable exists when the command is executed.",
            AddRequiredSender,
            false,
            "-- requireSender"
        ),
        new(
            "description",
            "The description of the command.",
            AddDescription,
            false,
            "-- description \"Used to ban a player\""
        ),
        new(
            "neededPermission",
            """
            The permission that the player has to have in order to be able to use this command.
            You can provide multiple permissions, and if the player has any of the listed permissions, they will be able to use the command.
            """,
            AddNeededPermission,
            false,
            "-- neededPermission ban.use ban.bypass"
        ),
        new(
            "noPermissionMessage",
            "Defines a message for when the sender does not have the needed permission (defined in 'neededPermission' argument).",
            AddNoPermissionMessage,
            false,
            "-- noPermissionMessage \"You do not have the required permissions to ban a player!\""
        ),
        new(
            "neededRank",
            """
            The required remote admin rank in order to have access to this command.
            You can provide multiple ranks, and if the player has any of the listed ranks, they will be able to use the command.
            """,
            AddNeededRank,
            false,
            "-- neededRank owner admin moderator staff"
        ),
        new(
            "invalidRankMessage",
            "Defines a message for when the sender does not have the needed rank (defined in 'neededRank' argument).",
            AddInvalidRankMessage,
            false,
            "-- invalidRankMessage \"You are not server staff!\""
        ),
        new(
            "cooldown",
            "The time the player has to wait before being able to use the command again.",
            args => AddCooldown(args, false),
            false,
            "-- cooldown 30s"
        ),
        new(
            "onCooldownMessage",
            """
            Defines a message for when the player tries to run a command but is on cooldown. 
            Additionally, you can use %time% in the message to show the remaining time (in seconds) the player has to wait before being able to use the command again.
            """,
            args => AddOnCooldownMessage(args, false),
            false,
            "-- onCooldownMessage \"You are on cooldown! You can use this command in %time% seconds.\""
        ),
        new(
            "globalCooldown",
            """
            The time all players have to wait before being able to use the command again.
            If anyone uses a command, everyone else will be unable to use it for the specified duration.
            This also applies to the server console.
            """,
            args => AddCooldown(args, true),
            false,
            "-- globalCooldown 30s"
        ),
        new(
            "onGlobalCooldownMessage",
            """
            Defines a message for when someone tries to run a command but is on global cooldown. 
            Additionally, you can use %time% in the message to show the remaining time (in seconds) someone has to wait before being able to use the command.
            """,
            args => AddOnCooldownMessage(args, true),
            false,
            "-- onGlobalCooldownMessage \"This command is on cooldown! You can use this command in %time% seconds\""
        ),
        new(
            "maxUses",
            "The maximum number of times a player can use this command.",
            args => AddMaxUses(args, false),
            false,
            "-- maxUses 5"
        ),
        new(
            "onMaxUsesMessage",
            "Defines a message for when the player tries to run a command but has reached their maximum usage limit.",
            args => AddOnMaxUsesMessage(args, false),
            false,
            "-- onMaxUsesMessage \"You have already used this command 5 times!\""
        ),
        new(
            "globalMaxUses",
            "The maximum number of times this command can be used globally.",
            args => AddMaxUses(args, true),
            false,
            "-- globalMaxUses 10"
        ),
        new(
            "onGlobalMaxUsesMessage",
            "Defines a message for when the command has reached its global usage limit.",
            args => AddOnMaxUsesMessage(args, true),
            false,
            "-- onGlobalMaxUsesMessage \"This command has reached its global usage limit!\""
        ),
        new(
            "arguments",
            """
            The arguments that this command expects in order to run. 
            The script cannot run unless every single argument is specified. 
            
            When the command is ran, the provided values for the arguments turn into their own literal local variables for you to use in the script. 
            For example: making a command with an argument 'name' will then create a local variable '$name' in your script.
            The variable keeps your exact spelling, so an argument 'Name' creates '$Name'.
            Each argument needs a different name (upper and lower case count as the same).

            If you want some arguments to be optional, you can use the '?' symbol after the argument name. 
            For example: 'reason?' argument will be optional, and if the sender does not provide a value for it, the script will still run.
            Then, the '$reason' command will not be created in your script.
            
            (the '?' suffix is NOT added to the variable names)
            """,
            AddArguments,
            false,
            "-- arguments id time reason?"
        )
    ];
    
    [Flags]
    public enum ConsoleType
    {
        None        = 0,
        Player      = 1 << 0,
        RemoteAdmin = 1 << 1,
        Server      = 1 << 2
    }

    public override Result Bind()
    {
        if (ScriptCommands.Values.FirstOrDefault(flag => !ReferenceEquals(flag, this)
                && string.Equals(flag.Command.Command, Command.Command, StringComparison.OrdinalIgnoreCase))
            is { } owner)
        {
            return $"A custom command named '{Command.Command}' is already registered by script '{owner.ScriptName}'. " +
                   "Rename one of the commands, or disable one of the scripts, then run 'serreload'.";
        }
        
        if (Command.RequireSender && Command.ConsoleTypes.HasFlag(ConsoleType.Server))
        {
            return "'requireSender' flag argument: 'server' console cannot provide @sender variable.";
        }
        
        ScriptCommands[Command] = this;
        
        foreach (var console in Command.ConsoleTypes.GetFlags())
        {
            // A previous unregister attempt may have failed. In that case the
            // command is still connected and must not be registered twice.
            if (_boundConsoles.Contains(console))
            {
                continue;
            }

            try
            {
                switch (console)
                {
                    case ConsoleType.Player:
                        QueryProcessor.DotCommandHandler.RegisterCommand(Command);
                        break;
                    case ConsoleType.Server:
                        Console.ConsoleCommandHandler.RegisterCommand(Command);
                        break;
                    case ConsoleType.RemoteAdmin:
                        CommandProcessor.RemoteAdminCommandHandler.RegisterCommand(Command);
                        break;
                    case ConsoleType.None:
                    default:
                        throw new CoreInvariantException();
                }

                _boundConsoles.Add(console);
            }
            catch (Exception exception)
            {
                Unbind();
                return $"Failed to register command '{Command.Command}' for {console} console: " +
                       exception.Message;
            }
        }

        return true;
    }

    public override void Unbind()
    {
        ScriptCommands.Remove(Command);
        
        foreach (var console in _boundConsoles.ToArray())
        {
            try
            {
                switch (console)
                {
                    case ConsoleType.Player:
                        QueryProcessor.DotCommandHandler.UnregisterCommand(Command);
                        break;
                    case ConsoleType.Server:
                        Console.ConsoleCommandHandler.UnregisterCommand(Command);
                        break;
                    case ConsoleType.RemoteAdmin:
                        CommandProcessor.RemoteAdminCommandHandler.UnregisterCommand(Command);
                        break;
                    case ConsoleType.None:
                    default:
                        throw new CoreInvariantException();
                }
            }
            catch (Exception exception)
            {
                var errorId = Guid.NewGuid().ToString("N")[..8];
                Log.Error(
                    $"SER could not remove custom command '{Command.Command}' from the {console} console " +
                    $"[{errorId}]. The previous command remains active; SER will retry during the next reload.\n" +
                    exception);
                continue;
            }

            _boundConsoles.Remove(console);
        }
    }

    public override Result OnScriptRunning(Script scr, out bool mustReport)
    {
        mustReport = true;
        if (Command.RequireSender 
            && !scr.LocalVariables.Any(var => var is PlayerVariable { Name: "sender" }))
        {
             return "Command was sent in a way that did not grant a @sender player variable. " +
                    "Did you run a command meant for players using a server console?";
        }
        
        if (base.OnScriptRunning(scr, out _).HasErrored(out var error)) return error;
        
        if (scr.HasFlag<OnEventFlag>())
        {
            return $"Detected conflicting flag: {nameof(OnEventFlag)}.";
        }
        
        if (scr.RunReason == RunReason.CustomCommand)
        {
            return true;
        }

        return $"This script runs only when someone uses the '{Command.Command}' command.";
    }

    public class CustomCommand : ICommand, IUsageProvider, IHelpProvider
    {
        public bool Execute(ArraySegment<string> arguments, ICommandSender sender, out string response)
        {
            if (RunAttachedScript(this, ScriptExecutor.Get(sender), arguments.ToArray())
                .HasErrored(out var error))
            {
                response = error;
                return false;       
            }
        
            response = "Command executed.";
            return true;
        }

        public required string Command { get; init; }
        public string[] Aliases => [];
        public string Description { get; set; } = "";
        public string[] Usage { get; set; } = [];
        public ConsoleType ConsoleTypes = ConsoleType.Server | ConsoleType.RemoteAdmin;

        public bool RequireSender = false;
        
        public string[] NeededRanks = [];
        public string? InvalidRankMessage;
        
        public string[] NeededPermissions = [];
        public string? NoPermissionMessage;
        
        public TimeSpan PlayerCooldown = TimeSpan.Zero;
        // Keyed by PlayerKey, not by Player: LabAPI creates a new Player object on every join,
        // so rejoining must not reset a player's cooldown or use count.
        public Dictionary<string, DateTime> NextEligibleDateForPlayer { get; } = [];
        public string? OnCooldownMessage;
        
        public TimeSpan GlobalCooldown = TimeSpan.Zero;
        public DateTime? NextEligibleDateForGlobal;
        public string? OnGlobalCooldownMessage;
        
        public int MaxUses = 0;
        public readonly Dictionary<string, int> PlayerUses = [];
        public string? OnMaxUsesMessage;
        
        public int GlobalMaxUses = 0;
        public int GlobalUses = 0;
        public string? OnGlobalMaxUsesMessage;
        
        public string GetHelp(ArraySegment<string> arguments)
        {
            return $"Description: {Description}\n" +
                   $"Arguments: {Usage.Select(arg => $"[{arg}]").JoinStrings(" ")}";
        }
    }

    public static readonly Dictionary<CustomCommand, CustomCommandFlag> ScriptCommands = [];

    public CustomCommand Command = null!;

    private static CustomCommandFlag? ResolveFlag(CustomCommand cmd)
    {
        if (ScriptCommands.TryGetValue(cmd, out var flag))
        {
            return flag;
        }

        return ScriptCommands.Values.FirstOrDefault(candidate =>
            string.Equals(candidate.Command.Command, cmd.Command, StringComparison.OrdinalIgnoreCase));
    }

    public static Result RunAttachedScript(CustomCommand cmd, ScriptExecutor sender, string[] args)
    {
        const string scriptNotFound = "The script that was supposed to handle this command was not found.";
        if (ResolveFlag(cmd) is not { } flag)
        {
            return scriptNotFound;
        }

        // Load any saved edits first, so the checks below use the command rules
        // (permissions, ranks, arguments, limits) from the version that will run.
        // A flag without a script name never came from a file (AuditRegressionChecks builds one).
        if (!string.IsNullOrWhiteSpace(flag.ScriptName))
        {
            FileSystem.FileSystem.RefreshRequested(flag.ScriptName);
        }

        if (ResolveFlag(cmd) is not { } currentFlag)
        {
            return scriptNotFound;
        }

        flag = currentFlag;
        cmd = flag.Command;

        if (ValidateConsole(cmd, sender) is { } consoleError)
        {
            return consoleError;
        }

        var player = (sender as IPlayerExecutor)?.Player;
        if (player is not null && ValidatePlayer(cmd, player) is { } plrErr)
        {
            return plrErr;
        }

        if (cmd.GlobalMaxUses > 0 && cmd.GlobalUses >= cmd.GlobalMaxUses)
        {
            if (cmd.OnGlobalMaxUsesMessage is not null)
            {
                return cmd.OnGlobalMaxUsesMessage;
            }

            return "This command has reached its global usage limit.";
        }

        if (cmd.GlobalCooldown > TimeSpan.Zero)
        {
            if (cmd.NextEligibleDateForGlobal is { } nextEligibleDate
                && nextEligibleDate > DateTime.UtcNow)
            {
                var timeRemaining = Math.Round(
                    (nextEligibleDate - DateTime.UtcNow).TotalSeconds, 
                    MidpointRounding.AwayFromZero
                );
                
                if (cmd.OnGlobalCooldownMessage is not null)
                {
                    return cmd.OnGlobalCooldownMessage.Replace("%time%", timeRemaining.ToString("F1"));
                }

                return $"This command is on cooldown! You will be able to use this command in {timeRemaining} seconds.";
            }
            
        }
        
        if (Tokenizer.SliceLine(args.JoinStrings(" "))
            .HasErrored(out var sliceError, out var outSlices))
        {
            return sliceError;
        }

        var provided = outSlices.ToArray();
        var requiredArgumentLen = cmd.Usage.Count(arg => arg.Last() != '?');
        if (provided.Length < requiredArgumentLen)
        {
            return "Not enough arguments. " +
                   $"Expected at least {requiredArgumentLen}, but got {provided.Length}.";
        }

        if (provided.Length > cmd.Usage.Length)
        {
            return "Too many arguments. " +
                   $"Expected at most {cmd.Usage.Length}, but got {provided.Length}.";
        }

        // The script was already refreshed above. Use that exact accepted version, without a
        // second refresh, so the code that runs always matches the rules checked above.
        if (FileSystem.FileSystem.GetScriptSection(flag.ScriptName)
            .HasErrored(out var error, out var section))
        {
            return error;
        }

        var script = Script.CreateByVerifiedSection(section, sender);

        for (var index = 0; index < provided.Length; index++)
        {
            var slice = provided[index];
            var argVariable = cmd.Usage[index];
            // Keep the spelling from '-- arguments': 'Name' becomes $Name.
            var name = argVariable;

            if (Tokenizer.GetTokenFromSlice(slice, null, null)
                .HasErrored(out error, out var token))
            {
                return $"Cannot understand input '{slice.Value}' for argument '{argVariable}'. ".AsError() +
                       error.AsError();
            }

            LiteralValue value;
            if (token is IValueToken { IsConstant: true } valToken 
                && valToken.Value().WasSuccessful(out var tempVal)
                && tempVal is LiteralValue tempVal2)
            {
                value = tempVal2;
            }
            else
            {
                value = new StaticTextValue(token.BestStaticTextRepr());
            }

            if (name.Last() == '?')
            {
                name = name[..^1];
            }
            
            script.AddLocalVariable(new LiteralVariable(name, value));
        }

        script.AddLocalVariable(new ReferenceVariable("command", new ReferenceValue<CustomCommand>(cmd)));

        // Reserve usage only after every command check and argument conversion succeeds.
        // Do this before Run so a script cannot re-enter the command before its limits apply.
        var now = DateTime.UtcNow;
        if (player is not null)
        {
            if (cmd.PlayerCooldown > TimeSpan.Zero)
                cmd.NextEligibleDateForPlayer[PlayerKey(player)] = now + cmd.PlayerCooldown;
            if (cmd.MaxUses > 0)
            {
                cmd.PlayerUses.TryGetValue(PlayerKey(player), out var uses);
                cmd.PlayerUses[PlayerKey(player)] = uses + 1;
            }
        }
        if (cmd.GlobalCooldown > TimeSpan.Zero)
            cmd.NextEligibleDateForGlobal = now + cmd.GlobalCooldown;
        
        if (cmd.GlobalMaxUses > 0)
        {
            cmd.GlobalUses++;
        }
        
        script.Run(RunReason.CustomCommand);
        return true;
    }

    private static string? ValidateConsole(CustomCommand cmd, ScriptExecutor sender)
    {
        var console = sender switch
        {
            PlayerConsoleExecutor => ConsoleType.Player,
            RemoteAdminExecutor => ConsoleType.RemoteAdmin,
            ServerConsoleExecutor => ConsoleType.Server,
            _ => ConsoleType.None
        };

        return console != ConsoleType.None && cmd.ConsoleTypes.HasFlag(console)
            ? null
            : "This command is not available from this console.";
    }

    public static string PlayerKey(Player plr) =>
        plr.IsDummy || string.IsNullOrEmpty(plr.UserId) ? $"#{plr.PlayerId}" : plr.UserId;

    private static string? ValidatePlayer(CustomCommand cmd, Player plr)
    {
        Log.Debug($"handling player in command {cmd.Command}");
        if (cmd.NeededRanks.Any())
        {
            if (plr.UserGroup is not { } group || cmd.NeededRanks.All(rank => group.Name != rank))
            {
                if (cmd.InvalidRankMessage is not null)
                {
                    return cmd.InvalidRankMessage;
                }
                
                return "This command is reserved for players with a rank: " +
                       $"{cmd.NeededRanks.Select(r => $"'{r}'").JoinStrings(" or ")}";
            }
        }

        if (cmd.NeededPermissions.Any() && !plr.HasAnyPermission(cmd.NeededPermissions))
        {
            if (cmd.NoPermissionMessage is not null)
            {
                return cmd.NoPermissionMessage;
            }
            
            return "You do not have one of the required permissions to use this command. " +
                   $"Required permissions: {cmd.NeededPermissions.JoinStrings(", ")}.";    
        }
        
        if (cmd.MaxUses > 0)
        {
            cmd.PlayerUses.TryGetValue(PlayerKey(plr), out var uses);
            if (uses >= cmd.MaxUses)
            {
                if (cmd.OnMaxUsesMessage is not null)
                {
                    return cmd.OnMaxUsesMessage;
                }

                return "You have reached the maximum number of times you can use this command.";
            }
        }

        if (cmd.PlayerCooldown <= TimeSpan.Zero)
        {
            return null;
        }
        
        if (cmd.NextEligibleDateForPlayer.TryGetValue(PlayerKey(plr), out var nextEligibleDate) && nextEligibleDate > DateTime.UtcNow)
        {
            var timeRemaining = Math.Round(
                (nextEligibleDate - DateTime.UtcNow).TotalSeconds,
                MidpointRounding.AwayFromZero
            );
            
            if (cmd.OnCooldownMessage is not null)
            {
                return cmd.OnCooldownMessage.Replace("%time%", timeRemaining.ToString("F1"));
            }
            
            return $"You are on cooldown! You will be able to use this command in {timeRemaining} seconds.";
        }
        
        return null;
    }
    
    private Result AddArguments(string[] args)
    {
        var onlyOptionals = false;
        var usedNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var arg in args)
        {
            if (string.IsNullOrWhiteSpace(arg))
            {
                return "An argument name cannot be empty. Use a word made of letters, like 'reason'.";
            }

            var markedOptional = arg.Last() == '?';
            if (markedOptional)
            {
                onlyOptionals = true;
            }
            else if (onlyOptionals && !markedOptional)
            {
                return $"Argument '{arg}' is not optional, but previous arguments were marked as optional.";
            }

            var varName = markedOptional ? arg[..^1] : arg;
            if (!varName.All(char.IsLetter))
            {
                return $"Argument '{arg}' contains non-letter characters.";
            }
            
            if (markedOptional && arg.Length == 1)
            {
                return $"You cannot provide a {arg} as an argument.";
            }

            // Each argument becomes its own variable, so two names that differ only in
            // upper/lower case (or only by '?') would be too easy to mix up.
            if (!usedNames.Add(varName))
            {
                return $"Argument '{varName}' is listed more than once. " +
                       "Give each argument a different name (upper and lower case count as the same).";
            }
        }

        Command.Usage = args;
        return true;
    }

    private Result AddConsoleType(string[] args)
    {
        ConsoleType types = default;
        foreach (var arg in args)
        {
            if (Enum.TryParse(arg, true, out ConsoleType consoleType))
            {
                types |= consoleType;
                continue;
            }

            return $"Value '{arg}' is not a valid {nameof(ConsoleType)}";
        }
        
        Command.ConsoleTypes = types;
        return true;
    }

    private Result AddRequiredSender(string[] args)
    {
        if (args.Length != 0) return "Required sender cannot be specified.";
        Command.RequireSender = true;
        return true;
    }

    private Result AddDescription(string[] args)
    {
        Command.Description = args.JoinStrings(" ");
        return true;
    }

    private Result AddNeededPermission(string[] args)
    {
        Command.NeededPermissions = args;
        return true;
    }
    
    private Result AddNoPermissionMessage(string[] args)
    {
        Command.NoPermissionMessage = args.JoinStrings(" ");
        return true;
    }
    
    private Result AddNeededRank(string[] args)
    {
        Command.NeededRanks = args;
        return true;
    }

    private Result AddInvalidRankMessage(string[] args)
    {
        Command.InvalidRankMessage = args.JoinStrings(" ");
        return true;
    }
    
    private Result AddCooldown(string[] args, bool isGlobal)
    {
        switch (args.Length)
        {
            case < 1: return "Cooldown requires a duration value.";
            case > 1: return $"Cooldown expects only a single duration value, got given {args.Length} instead.";
        }

        var rawValue = args[0];
        if (Tokenizer.GetTokenFromString(rawValue, null, null).HasErrored(out _, out var token) 
            || token is not DurationToken durationToken)
        {
            return $"Value '{rawValue}' is not a valid duration.";
        }

        if (isGlobal)
        {
            Command.GlobalCooldown = durationToken.Value;
        }
        else
        {
            Command.PlayerCooldown = durationToken.Value;
        }
        
        return true;
    }

    private Result AddOnCooldownMessage(string[] args, bool isGlobal)
    {
        if (isGlobal)
        {
            Command.OnGlobalCooldownMessage = args.JoinStrings(" ");
        }
        else
        {
            Command.OnCooldownMessage = args.JoinStrings(" ");
        }
        
        return true;
    }

    private Result AddMaxUses(string[] args, bool isGlobal)
    {
        if (args.Length != 1)
        {
            return "Max uses requires exactly one integer value.";
        }

        if (!int.TryParse(args[0], out var maxUses) || maxUses < 0)
        {
            return $"Value '{args[0]}' is not a valid positive integer.";
        }

        if (isGlobal)
        {
            Command.GlobalMaxUses = maxUses;
        }
        else
        {
            Command.MaxUses = maxUses;
        }

        return true;
    }

    private Result AddOnMaxUsesMessage(string[] args, bool isGlobal)
    {
        if (isGlobal)
        {
            Command.OnGlobalMaxUsesMessage = args.JoinStrings(" ");
        }
        else
        {
            Command.OnMaxUsesMessage = args.JoinStrings(" ");
        }

        return true;
    }
}
