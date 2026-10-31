using LabApi.Features.Wrappers;

namespace SER.Code.MethodSystem.Methods.ItemMethods;

internal static class ItemOwnership
{
    /// <summary>
    /// Returns the player who has the item in their inventory right now.
    /// The game keeps an item's last owner after it is dropped, used or destroyed, so the owner field alone is not
    /// enough: the item must still be in that player's inventory.
    /// </summary>
    public static Player? GetHolder(Item item)
    {
        if (item.IsDestroyed || item.CurrentOwner is not { IsDestroyed: false } owner)
            return null;

        return owner.Inventory.UserInventory.Items.TryGetValue(item.Serial, out var itemBase) && itemBase == item.Base
            ? owner
            : null;
    }
}
