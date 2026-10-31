using System.Collections;
using CustomPlayerEffects;
using LabApi.Features.Wrappers;
using MapGeneration;
using PlayerRoles;
using PlayerRoles.FirstPersonControl;
using PlayerRoles.FirstPersonControl.Thirdperson.Subcontrollers;
using PlayerRoles.PlayableScps.Scp079;
using Respawning.NamingRules;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.MethodSystem.Methods.CustomRoleMethods.Structures;
using SER.Code.ValueSystem.PropertySystem;
using VoiceChat.Playbacks;
using ValueType = SER.Code.ValueSystem.Other.ValueType;

namespace SER.Code.ValueSystem;

public class PlayerValue : Value, IValueWithProperties, IEnumerable<Player>
{
    public PlayerValue(Player? plr)
    {
        Players = plr is not null
            ? [plr]
            : [];
    }

    public PlayerValue(IEnumerable<Player> players)
    {
        Players = players.ToArray();
    }

    public PlayerValue()
    {
        Players = [];
    }

    public Player[] Players { get; }

    public override bool Equals(Value? other) => other is PlayerValue otherP && Players.SequenceEqual(otherP.Players);

    public override int HashCode => Players.Select(plr => plr.UserId).GetEnumerableHashCode();

    [UsedImplicitly]
    public new static string FriendlyName => "player value";

    private static Dictionary<string, IValueWithProperties.PropInfo>? _properties;
    public Dictionary<string, IValueWithProperties.PropInfo> Properties => _properties ??=
        PropertyInfoMap.ToDictionary(pair => pair.Key.ToString().LowerFirst(), pair => pair.Value, StringComparer.OrdinalIgnoreCase)
            .Append(new KeyValuePair<string, IValueWithProperties.PropInfo>("valType",
                new IValueWithProperties.PropInfo<PlayerValue, EnumValue<ValueType>>(_ => ValueType.Player, "The type of the value")))
            .ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.OrdinalIgnoreCase);

    public enum PlayerProperty
    {
        None = 0,
        Name,
        DisplayName,
        Role,
        RoleRef,
        Team,
        Inventory,
        ItemCount,
        HeldItem,
        HeldItemRef,
        IsAlive,
        UserId,
        PlayerId,
        CustomInfo,
        RoomRef,
        Health,
        MaxHealth,
        ArtificialHealth,
        MaxArtificialHealth,
        HumeShield,
        MaxHumeShield,
        HumeShieldRegenRate,
        Effects,
        EffectReferences,
        GroupName,
        PosX,
        PosY,
        PosZ,
        IsDisarmed,
        IsMuted,
        IsIntercomMuted,
        IsGlobalModerator,
        IsNorthwoodStaff,
        IsBypassEnabled,
        IsGodModeEnabled,
        IsNoclipEnabled,
        Gravity,
        RoleChangeReason,
        RoleSpawnFlags,
        AuxiliaryPower,
        Emotion,
        Experience,
        MaxAuxiliaryPower,
        SizeX,
        SizeY,
        SizeZ,
        AccessTier,
        RelativeX,
        RelativeY,
        RelativeZ,
        IsNpc,
        IsDummy,
        IsSpeaking,
        IsSpectatable,
        IsJumping,
        IsGrounded,
        Stamina,
        MovementState,
        RoleColor,
        LifeId,
        UnitId,
        Unit,
        CRole,
        IsTransmitting,
        HasRemoteAdminAccess,
        Zone
    }

    private class Info<T>(Func<Player, T> handler, string? description)
        : IValueWithProperties.PropInfo<Player, T>(handler, description) where T : Value
    {
        protected override Func<object, object>? Translator { get; } =
            obj => obj is PlayerValue { Players.Length: 1 } val ? val.Players[0] : obj;

        protected override string? DescribeWrongInput(object obj) => obj switch
        {
            PlayerValue { Players.Length: 0 } =>
                "This property needs exactly one player, but there are no players here.",
            PlayerValue players =>
                $"This property needs exactly one player, but there are {players.Players.Length} here. " +
                "Use 'over' to go through them one by one, or pick one first, for example with Take @all 1.",
            _ => null
        };
    }

    public static readonly Dictionary<PlayerProperty, IValueWithProperties.PropInfo> PropertyInfoMap = new()
    {
        [PlayerProperty.Name] = new Info<StaticTextValue>(plr => plr.Nickname, null),
        [PlayerProperty.DisplayName] = new Info<StaticTextValue>(plr => plr.DisplayName.Replace("<color=#855439>*</color>", ""), null),
        [PlayerProperty.Role] = new Info<EnumValue<RoleTypeId>>(plr => plr.Role.ToEnumValue(), null),
        [PlayerProperty.RoleRef] = new Info<ReferenceValue<PlayerRoleBase>>(plr => new(plr.RoleBase), null),
        [PlayerProperty.Team] = new Info<EnumValue<Team>>(plr => plr.Team.ToEnumValue(), null),
        [PlayerProperty.Inventory] = new Info<CollectionValue<Item>>(plr => new(plr.Inventory.UserInventory.Items.Values.Select(Item.Get).RemoveNulls()), $"A collection of references to {nameof(Item)} objects"),
        [PlayerProperty.ItemCount] = new Info<NumberValue>(plr => (decimal)plr.Inventory.UserInventory.Items.Count, null),
        [PlayerProperty.HeldItem] = new Info<EnumValue<ItemType>>(plr => plr.CurrentItem?.Type ?? ItemType.None, null),
        [PlayerProperty.HeldItemRef] = new Info<ReferenceValue<Item>>(plr => new(plr.CurrentItem), "A reference to the item the player is holding"),
        [PlayerProperty.IsAlive] = new Info<BoolValue>(plr => plr.IsAlive, null),
        [PlayerProperty.UserId] = new Info<StaticTextValue>(plr => plr.UserId, "The ID of the account (like SteamID64)"),
        [PlayerProperty.PlayerId] = new Info<NumberValue>(plr => plr.PlayerId, "The ID that the server assigned for this round"),
        [PlayerProperty.CustomInfo] = new Info<StaticTextValue>(plr => plr.CustomInfo ?? string.Empty, "Custom info set by the server, or empty text when none is set"),
        [PlayerProperty.RoomRef] = new Info<ReferenceValue<Room>>(plr => new(plr.Room), "A reference to the room the player is in"),
        [PlayerProperty.Health] = new Info<NumberValue>(plr => (decimal)plr.Health, null),
        [PlayerProperty.MaxHealth] = new Info<NumberValue>(plr => (decimal)plr.MaxHealth, null),
        [PlayerProperty.ArtificialHealth] = new Info<NumberValue>(plr => (decimal)plr.ArtificialHealth, null),
        [PlayerProperty.MaxArtificialHealth] = new Info<NumberValue>(plr => (decimal)plr.MaxArtificialHealth, null),
        [PlayerProperty.HumeShield] = new Info<NumberValue>(plr => (decimal)plr.HumeShield, null),
        [PlayerProperty.MaxHumeShield] = new Info<NumberValue>(plr => (decimal)plr.MaxHumeShield, null),
        [PlayerProperty.HumeShieldRegenRate] = new Info<NumberValue>(plr => (decimal)plr.HumeShieldRegenRate, null),
        [PlayerProperty.Effects] = new Info<CollectionValue<TextValue>>(plr => new(plr.ActiveEffects.Select(e => e.GetType().Name.ToStaticTextValue())), "Collection of names of active effects"),
        [PlayerProperty.EffectReferences] = new Info<CollectionValue<ReferenceValue<StatusEffectBase>>>(plr => new(plr.ActiveEffects), "Collection of references of active effects"),
        [PlayerProperty.GroupName] = new Info<StaticTextValue>(plr => plr.UserGroup is null ? string.Empty : plr.GroupName ?? string.Empty, "The name of the group (like admin or vip), or empty text when the player has no group"),
        [PlayerProperty.PosX] = new Info<NumberValue>(plr => (decimal)plr.Position.x, null),
        [PlayerProperty.PosY] = new Info<NumberValue>(plr => (decimal)plr.Position.y, null),
        [PlayerProperty.PosZ] = new Info<NumberValue>(plr => (decimal)plr.Position.z, null),
        [PlayerProperty.IsDisarmed] = new Info<BoolValue>(plr => plr.IsDisarmed, null),
        [PlayerProperty.IsMuted] = new Info<BoolValue>(plr => plr.IsMuted, null),
        [PlayerProperty.IsIntercomMuted] = new Info<BoolValue>(plr => plr.IsIntercomMuted, null),
        [PlayerProperty.IsGlobalModerator] = new Info<BoolValue>(plr => plr.IsGlobalModerator, null),
        [PlayerProperty.IsNorthwoodStaff] = new Info<BoolValue>(plr => plr.IsNorthwoodStaff, null),
        [PlayerProperty.IsBypassEnabled] = new Info<BoolValue>(plr => plr.IsBypassEnabled, null),
        [PlayerProperty.IsGodModeEnabled] = new Info<BoolValue>(plr => plr.IsGodModeEnabled, null),
        [PlayerProperty.IsNoclipEnabled] = new Info<BoolValue>(plr => plr.IsNoclipEnabled, null),
        [PlayerProperty.Gravity] = new Info<NumberValue>(plr => -(decimal)plr.Gravity.y, null),
        [PlayerProperty.RoleChangeReason] = new Info<EnumValue<RoleChangeReason>>(plr => plr.RoleBase.ServerSpawnReason.ToEnumValue(), null),
        [PlayerProperty.RoleSpawnFlags] = new Info<EnumValue<RoleSpawnFlags>>(plr => plr.RoleBase.ServerSpawnFlags.ToEnumValue(), null),
        [PlayerProperty.AuxiliaryPower] = new Info<NumberValue>(plr =>
        {
            if (plr.RoleBase is Scp079Role scp)
            {
                if (scp.SubroutineModule.TryGetSubroutine(out Scp079AuxManager man))
                {
                    return (decimal)man.CurrentAux;
                }
            }

            return -1;
        }, "Returns player Aux power if he is SCP-079, otherwise returns -1"),
        [PlayerProperty.Experience] = new Info<NumberValue>(plr =>
        {
            if (plr.RoleBase is Scp079Role scp)
            {
                if (scp.SubroutineModule.TryGetSubroutine(out Scp079TierManager tier))
                {
                    return tier.TotalExp;
                }
            }

            return -1;
        }, "Returns player EXP if he is SCP-079, otherwise returns -1"),
        [PlayerProperty.Emotion] = new Info<EnumValue<EmotionPresetType>>(plr => plr.Emotion.ToEnumValue(), "Current emotion (e.g. Neutral, Chad)"),
        [PlayerProperty.MaxAuxiliaryPower] = new Info<NumberValue>(plr =>
        {
            if (plr.RoleBase is Scp079Role scp)
            {
                if (scp.SubroutineModule.TryGetSubroutine(out Scp079AuxManager man))
                {
                    return (decimal)man.MaxAux;
                }
            }

            return -1;
        }, "Returns the player's Maximum Auxiliary Power if they are SCP-079, otherwise returns -1"),
        [PlayerProperty.SizeX] = new Info<NumberValue>(plr => (decimal)plr.Scale.x, null),
        [PlayerProperty.SizeY] = new Info<NumberValue>(plr => (decimal)plr.Scale.y, null),
        [PlayerProperty.SizeZ] = new Info<NumberValue>(plr => (decimal)plr.Scale.z, null),
        [PlayerProperty.AccessTier] = new Info<NumberValue>(plr =>
        {
            if (plr.RoleBase is Scp079Role scp)
            {
                if (scp.SubroutineModule.TryGetSubroutine(out Scp079TierManager tier))
                {
                    return tier.AccessTierLevel;
                }
            }

            return -1;
        }, "Returns the player's Access Tier Level if they are SCP-079, otherwise returns -1"),
        [PlayerProperty.RelativeX] = new Info<NumberValue>(plr => (decimal)plr.RelativeRoomPosition().x, "Returns the player's x relative to the current room or 0 if in no room"),
        [PlayerProperty.RelativeY] = new Info<NumberValue>(plr => (decimal)plr.RelativeRoomPosition().y, "Returns the player's y relative to the current room or 0 if in no room"),
        [PlayerProperty.RelativeZ] = new Info<NumberValue>(plr => (decimal)plr.RelativeRoomPosition().z, "Returns the player's z relative to the current room or 0 if in no room"),
        [PlayerProperty.IsNpc] = new Info<BoolValue>(plr => plr.IsNpc, "True if it's a player without any client connected to it"),
        [PlayerProperty.IsDummy] = new Info<BoolValue>(plr => plr.IsDummy, null),
        [PlayerProperty.IsSpeaking] = new Info<BoolValue>(plr => plr.IsSpeaking, null),
        [PlayerProperty.IsSpectatable] = new Info<BoolValue>(plr => plr.IsSpectatable, null),
        [PlayerProperty.IsJumping] = new Info<BoolValue>(plr => plr.RoleBase is IFpcRole currentRole && currentRole.FpcModule.Motor.JumpController.IsJumping, null),
        [PlayerProperty.IsGrounded] = new Info<BoolValue>(plr => plr.ReferenceHub.IsGrounded(), null),
        [PlayerProperty.Stamina] = new Info<NumberValue>(plr => (decimal)plr.StaminaRemaining, "Remaining stamina from 0 to 1 (1 = full)."),
        [PlayerProperty.MovementState] = new Info<TextValue>(plr => plr.RoleBase is IFpcRole currentRole ? currentRole.FpcModule.CurrentMovementState.ToString().ToStaticTextValue() : new("None"), "Returns the player's movement state or 'None' if the player is not a first-person role."),
        [PlayerProperty.RoleColor] = new Info<ColorValue>(plr => plr.RoleBase.RoleColor, "Returns a color value of the player's role color."),
        [PlayerProperty.LifeId] = new Info<NumberValue>(plr => plr.LifeId, null),
        [PlayerProperty.UnitId] = new Info<NumberValue>(plr => (decimal)plr.UnitId, null),
        [PlayerProperty.Unit] = new Info<TextValue>(plr => NamingRulesManager.ClientFetchReceived(plr.Team, plr.UnitId).ToStaticTextValue(), "Returns the player's unit (e.g FOXTROT-03) if player is NTF or Facility Guard, otherwise returns an empty text value."),
        [PlayerProperty.CRole] = new Info<ReferenceValue<CRole>>(plr => CRole.LifeIdAssignedRoles.TryGetValue(plr.LifeId, out var role) ? role : null, "Returns the player's CRole if player has a Custom Role, otherwise returns an invalid reference."),
        [PlayerProperty.IsTransmitting] = new Info<BoolValue>(plr => PersonalRadioPlayback.IsTransmitting(plr.ReferenceHub), "Returns true if player is speaking through a radio, otherwise false."),
        [PlayerProperty.HasRemoteAdminAccess] = new Info<BoolValue>(plr => plr.RemoteAdminAccess, null),
        [PlayerProperty.Zone] = new Info<EnumValue<FacilityZone>>(plr => plr.Zone, "The facility zone the player is in.")
    };

    public override TryGet<object> ToCSharpObject(Type? targetType)
    {
        if (targetType is null) return TryGet<object>.Success(Players);
        if (targetType == typeof(Player))
        {
            if (Players.Length == 1) return Players[0];
            return "Target requires exactly one player, but multiple or none were provided.";
        }

        if (targetType.IsAssignableFrom(typeof(Player[]))) return TryGet<object>.Success(Players);
        if (targetType.IsAssignableFrom(typeof(List<Player>))) return TryGet<object>.Success(Players.ToList());
        if (targetType.IsAssignableFrom(typeof(IEnumerable<Player>))) return TryGet<object>.Success(Players.AsEnumerable());

        return $"Cannot convert players to {targetType.Name}";
    }

    public IEnumerator<Player> GetEnumerator()
    {
        return Players.AsEnumerable().GetEnumerator();
    }

    IEnumerator IEnumerable.GetEnumerator()
    {
        return GetEnumerator();
    }
}
