using SER.Code.ArgumentSystem.Arguments;
using SER.Code.ArgumentSystem.BaseArguments;
using SER.Code.Exceptions;
using SER.Code.MethodSystem.BaseMethods.Synchronous;
using SER.Code.MethodSystem.Structures;
using SER.Code.ValueSystem;
using SER.Code.VariableSystem.Variables;

namespace SER.Code.MethodSystem.Methods.CollectionVariableMethods;

[UsedImplicitly]
// ReSharper disable once InconsistentNaming
public class Coll_RemoveAtMethod : SynchronousMethod, ICanError
{
    public override string Description => "Removes a value at the provided index from a collection variable";

    public string[] ErrorReasons =>
    [
        "There is no value at the provided index."
    ];

    public override Argument[] ExpectedArguments { get; } =
    [
        new CollectionVariableArgument("collection variable"),
        new IntArgument("index", 1)
        {
            Description = "The place in the collection to remove the value from, starting from 1"
        }
    ];

    public override void Execute()
    {
        var collVar = Args.GetCollectionVariable("collection variable");
        var index = Args.GetInt("index");

        if (index > collVar.Value.CastedValues.Length)
            throw new ScriptRuntimeError(this, $"There is no value at index {index}.");

        Script.ReplaceVariable(
            new CollectionVariable(
                collVar.Name,
                CollectionValue.RemoveAt(collVar, index)
            )
        );
    }
}