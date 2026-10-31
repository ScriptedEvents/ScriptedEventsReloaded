using System.Globalization;
using YamlDotNet.Core;
using YamlDotNet.RepresentationModel;

namespace SER.Code.MethodSystem.Methods.ConfigMethods.Structures;

public class CustomConfig
{
    private readonly Dictionary<object, object>? _rootData;

    /// <exception cref="YamlException">The text is not valid YAML.</exception>
    public CustomConfig(string yamlContent)
    {
        if (string.IsNullOrWhiteSpace(yamlContent))
        {
            _rootData = new Dictionary<object, object>();
            return;
        }

        var stream = new YamlStream();
        stream.Load(new StringReader(yamlContent));

        if (stream.Documents.Count == 0)
        {
            _rootData = new Dictionary<object, object>();
            return;
        }

        _rootData = Convert(stream.Documents[0].RootNode, new ConversionState()) as Dictionary<object, object>;
    }

    /// <summary>
    /// Turns a YAML node into plain .NET values. Unquoted true/false become bool and unquoted numbers become
    /// decimal, so <c>cooldown: 30</c> gives a number. Quoted values (<c>"30"</c>) stay text.
    /// </summary>
    private sealed class ConversionState
    {
        // Track identity without YamlNode.GetHashCode(), which can itself walk recursive aliases.
        public readonly List<YamlNode> Path = [];
        public int RemainingNodes = 10000;
    }

    private static object? Convert(YamlNode node, ConversionState state)
    {
        if (state.Path.Any(parent => ReferenceEquals(parent, node)))
            throw new YamlException("This config contains an alias that refers back to itself. Remove the circular alias.");
        if (state.Path.Count >= 64 || --state.RemainingNodes < 0)
            throw new YamlException("This config is too large or nested too deeply. Split it into smaller configs and reduce repeated aliases.");

        state.Path.Add(node);
        try { return ConvertNode(node, state); }
        finally { state.Path.RemoveAt(state.Path.Count - 1); }
    }

    private static object? ConvertNode(YamlNode node, ConversionState state)
    {
        switch (node)
        {
            case YamlMappingNode mapping:
            {
                var dict = new Dictionary<object, object>();
                foreach (var pair in mapping.Children)
                {
                    if (pair.Key is not YamlScalarNode keyScalar)
                        throw new YamlException("Config keys must be text, not lists or maps.");
                    var key = keyScalar.Value ?? "";
                    dict[key] = Convert(pair.Value, state)!;
                }

                return dict;
            }
            case YamlSequenceNode sequence:
            {
                var list = new List<object>();
                foreach (var item in sequence.Children)
                {
                    list.Add(Convert(item, state)!);
                }

                return list;
            }
            case YamlScalarNode scalar:
            {
                var text = scalar.Value ?? "";
                if (scalar.Style is not ScalarStyle.Plain)
                    return text;

                // An empty value, ~ or null means "no value", the same as a missing key.
                if (text is "" or "~" or "null" or "Null" or "NULL")
                    return null;

                if (bool.TryParse(text, out var b))
                    return b;

                if (decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var number))
                    return number;

                return text;
            }
            default:
                return node.ToString();
        }
    }

    /// <summary>
    /// Navigates the YAML structure using a dynamic path and returns the value.
    /// </summary>
    /// <param name="path">The sequence of keys to navigate down the YAML tree.</param>
    /// <returns>The object value if found; otherwise, null.</returns>
    public object? GetValue(params string[] path)
    {
        if (_rootData == null || path == null || path.Length == 0)
        {
            return null;
        }

        object current = _rootData;

        foreach (var key in path)
        {
            // If the current node is a dictionary, try to fetch the next nested object
            if (current is Dictionary<object, object> dict)
            {
                if (dict.TryGetValue(key, out var nextNode))
                {
                    current = nextNode;
                }
                else
                {
                    // Key wasn't found in the dictionary
                    return null;
                }
            }
            else
            {
                // We are trying to navigate deeper, but the current node isn't a container
                return null;
            }
        }

        return current;
    }
}
