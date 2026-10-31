using System.Globalization;
using LabApi.Features.Wrappers;
using Newtonsoft.Json;
using Newtonsoft.Json.Serialization;
using SER.Code.Extensions;
using SER.Code.Helpers.ResultSystem;
using SER.Code.TokenSystem.Tokens.ValueTokens;
using SER.Code.ValueSystem;
using Db = System.Collections.Generic.Dictionary<string, SER.Code.FileSystem.Structures.Database.DatabaseValue>;

namespace SER.Code.FileSystem.Structures;

public class Database
{
    public readonly struct DatabaseValue(string type, object value)
    {
        public string Type { get; } = type;
        public object Value { get; } = value;
    }

    private static readonly JsonSerializerSettings Settings = new()
    {
        TypeNameHandling = TypeNameHandling.All,
        SerializationBinder = new DatabaseSerializationBinder(),
        // Keep text such as "2026-10-29T10:00:00" as text instead of turning it into a DateTime.
        DateParseHandling = DateParseHandling.None,
        // Read numbers with a decimal point as decimal so big and precise numbers survive a restart.
        FloatParseHandling = FloatParseHandling.Decimal
    };

    // The type names below are written into existing database files, so they must never change.
    private static readonly string TextTypeName = typeof(StaticTextValue).AccurateName;
    private static readonly string NumberTypeName = typeof(NumberValue).AccurateName;
    private static readonly string BoolTypeName = typeof(BoolValue).AccurateName;
    private static readonly string DurationTypeName = typeof(DurationValue).AccurateName;
    private static readonly string ColorTypeName = typeof(ColorValue).AccurateName;
    private static readonly string PlayerTypeName = typeof(PlayerValue).AccurateName;

    private readonly string _path;
    private readonly string _name;
    private readonly Db _db;

    protected Database(string path, Db db)
    {
        _path = path;
        _db = db;
        _name = Path.GetFileNameWithoutExtension(path);
        AllDatabases[path] = this;
    }

    // Keyed by the full, normalized file path so every spelling that opens the same file
    // (different casing on Windows, '/' vs '\') shares one cache, and nested names such as
    // "sub/Stats" never collide with a root "Stats".
    private static readonly Dictionary<string, Database> AllDatabases = new(
        Path.DirectorySeparatorChar == '\\' ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal);

    public static Result Create(string name)
    {
        if (FileSystem.GetContainedPath(FileSystem.DbDirPath, name, ".json")
            .HasErrored(out var error, out var path))
        {
            return error;
        }

        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            if (File.Exists(path)) return true;

            File.WriteAllText(path, "{}");
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return $"Could not create database '{name}': {ex.Message}";
        }
    }

    public static TryGet<Database> TryGet(string name)
    {
        if (FileSystem.GetContainedPath(FileSystem.DbDirPath, name, ".json")
            .HasErrored(out var pathError, out var path))
        {
            return pathError;
        }

        if (AllDatabases.TryGetValue(path, out var foundDb))
        {
            return foundDb;
        }

        if (!File.Exists(path))
        {
            return $"There is no database called '{name}'";
        }

        string content;
        try
        {
            content = File.ReadAllText(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return $"Could not read database '{name}': {ex.Message}";
        }

        try
        {
            if (JsonConvert.DeserializeObject<Db>(content, Settings) is not { } db)
            {
                return $"Database '{name}' is corrupted!";
            }

            return new Database(path, db);
        }
        catch (Exception ex)
        {
            return $"Database '{name}' is corrupted! {ex.Message}";
        }
    }

    public Result TrySet(string key, Value value, bool save = true)
    {
        string typeName;
        object saveVal;
        switch (value)
        {
            case ColorValue colorValue:
                // UnityEngine.Color exposes computed properties such as linear/gamma,
                // which recurse during JSON serialization. Persist its stable SER form.
                typeName = ColorTypeName;
                saveVal = colorValue.StringRep;
                break;
            case DurationValue durationValue:
                // Same text Newtonsoft wrote for TimeSpan in older builds, so both directions stay compatible.
                typeName = DurationTypeName;
                saveVal = durationValue.Value.ToString("c", CultureInfo.InvariantCulture);
                break;
            case TextValue textValue:
                // Covers interpolated text and enum values; both are read back as plain text.
                typeName = TextTypeName;
                saveVal = textValue.Value;
                break;
            case LiteralValue literalValue:
                typeName = literalValue.GetType().AccurateName;
                saveVal = literalValue.Value;
                break;
            case PlayerValue playerValue:
                typeName = PlayerTypeName;
                saveVal = playerValue.Players.Select(p => p.UserId).ToArray();
                break;
            default:
                return $"Value '{value}' cannot be stored in databases";
        }

        var hadPreviousValue = _db.TryGetValue(key, out var previousValue);
        _db[key] = new(typeName, saveVal);

        if (save && Save().HasErrored(out var error))
        {
            if (hadPreviousValue)
                _db[key] = previousValue;
            else
                _db.Remove(key);

            return error;
        }

        return true;
    }

    public Result RemoveKey(string key, bool save = true)
    {
        if (!_db.TryGetValue(key, out var removedValue))
            return true;

        _db.Remove(key);

        if (save && Save().HasErrored(out var error))
        {
            _db[key] = removedValue;
            return error;
        }

        return true;
    }

    public TryGet<DatabaseValue> HasKey(string key)
    {
        if (!_db.TryGetValue(key, out var val))
        {
            return $"There is no key called '{key}' in the '{_name}' database.";
        }

        return val;
    }

    public TryGet<Value> Get(string key)
    {
        if (HasKey(key).HasErrored(out var err, out var val))
        {
            return err;
        }

        if (val.Value is null)
        {
            return $"Value of key '{key}' cannot be read.";
        }

        if (Restore(val) is { } restored)
        {
            return restored;
        }

        return $"Value for key '{key}' is corrupted";
    }

    /// <summary>
    /// Rebuilds a SER value from what was read from disk. Accepts every form that older SER builds wrote.
    /// </summary>
    private static Value? Restore(DatabaseValue val)
    {
        var raw = val.Value;
        var type = val.Type;

        if (type == PlayerTypeName)
        {
            return raw is string[] playerIds
                ? Value.Parse(Player.ReadyList.Where(p => playerIds.Contains(p.UserId)))
                : null;
        }

        if (type == ColorTypeName)
        {
            return raw is string colorText && !ColorToken.TryParseColor(colorText).HasErrored(out _, out var color)
                ? new ColorValue(color)
                : null;
        }

        if (type == DurationTypeName)
        {
            return raw switch
            {
                TimeSpan span => new DurationValue(span),
                string text when TimeSpan.TryParseExact(text, "c", CultureInfo.InvariantCulture, out var span)
                    => new DurationValue(span),
                string text when TimeSpan.TryParse(text, CultureInfo.InvariantCulture, out var span)
                    => new DurationValue(span),
                long ticks => new DurationValue(TimeSpan.FromTicks(ticks)),
                _ => null
            };
        }

        if (type == NumberTypeName)
        {
            return ToDecimal(raw) is { } number ? new NumberValue(number) : null;
        }

        if (type == BoolTypeName)
        {
            return raw is bool b ? new BoolValue(b) : null;
        }

        // Plain text, interpolated text and enum values (EnumValue<...>) are all stored as text.
        if (type == TextTypeName
            || type == typeof(DynamicTextValue).AccurateName
            || type.StartsWith("EnumValue", StringComparison.Ordinal))
        {
            return raw switch
            {
                string text => new StaticTextValue(text),
                // Files read by older builds could have turned date-like text into a DateTime.
                DateTime date => new StaticTextValue(date.ToString("yyyy-MM-ddTHH:mm:ss.FFFFFFFK", CultureInfo.InvariantCulture)),
                _ => null
            };
        }

        return Value.Parse(raw) is { } value && value.GetType().AccurateName == type ? value : null;
    }

    private static decimal? ToDecimal(object raw)
    {
        try
        {
            switch (raw)
            {
                case decimal d:
                    return Normalize(d);
                case double or float:
                    return Normalize(Convert.ToDecimal(raw, CultureInfo.InvariantCulture));
                case IConvertible convertible and not string and not bool:
                    return convertible.ToDecimal(CultureInfo.InvariantCulture);
            }
        }
        catch (Exception ex) when (ex is OverflowException or InvalidCastException)
        {
            return null;
        }

        // Integers too big for a long arrive as BigInteger.
        return decimal.TryParse(raw.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed)
            ? Normalize(parsed)
            : null;
    }

    // JSON writes 5 as "5.0", which reads back as 5.0 and would print as "5.0". Drop the trailing zeros.
    private static decimal Normalize(decimal value) => value / 1.0000000000000000000000000000m;

    public Result Save()
    {
        string tempPath = _path + ".tmp";
        try
        {
            string json = JsonConvert.SerializeObject(_db, Formatting.Indented, Settings);

            // Write the new content next to the database first and swap it in only when it is
            // complete, so a full disk or a crash during the write never leaves a half-written file.
            using (var stream = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None))
            using (var writer = new StreamWriter(stream))
            {
                writer.Write(json);
                writer.Flush();
                stream.Flush(true);
            }

            ReplaceFile(tempPath, _path);
            return true;
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            TryDelete(tempPath);
            return $"Failed to save database '{_name}': {ex.Message}";
        }
    }

    private static void ReplaceFile(string source, string destination)
    {
        if (!File.Exists(destination))
        {
            File.Move(source, destination);
            return;
        }

        try
        {
            File.Replace(source, destination, null, ignoreMetadataErrors: true);
        }
        catch (PlatformNotSupportedException)
        {
            File.Delete(destination);
            File.Move(source, destination);
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Leftover temporary files are overwritten by the next save.
        }
    }

    private sealed class DatabaseSerializationBinder : ISerializationBinder
    {
        private static readonly string DatabaseValueName = typeof(DatabaseValue).FullName!;
        private const string DictionaryPrefix = "System.Collections.Generic.Dictionary`2[[System.String";

        public Type BindToType(string? assemblyName, string typeName)
        {
            // Resolve SER's own types directly. Plugin loaders load SER from bytes, and a lookup by
            // assembly name ("..., SER") is not guaranteed to find it on every runtime.
            if (typeName == DatabaseValueName)
                return typeof(DatabaseValue);

            if (typeName.StartsWith(DictionaryPrefix, StringComparison.Ordinal)
                && typeName.IndexOf(DatabaseValueName, StringComparison.Ordinal) >= 0)
                return typeof(Db);

            var qualifiedName = string.IsNullOrEmpty(assemblyName)
                ? typeName
                : $"{typeName}, {assemblyName}";
            var type = Type.GetType(qualifiedName, throwOnError: false);

            if (type is null || !IsAllowed(type))
            {
                throw new JsonSerializationException($"Type '{typeName}' is not allowed in a SER database.");
            }

            return type;
        }

        public void BindToName(Type serializedType, out string? assemblyName, out string? typeName)
        {
            if (!IsAllowed(serializedType))
            {
                throw new JsonSerializationException(
                    $"Type '{serializedType.FullName}' is not allowed in a SER database.");
            }

            assemblyName = serializedType.Assembly.FullName;
            typeName = serializedType.FullName;
        }

        private static bool IsAllowed(Type type)
        {
            if (type == typeof(DatabaseValue) ||
                type == typeof(Dictionary<string, DatabaseValue>) ||
                type == typeof(string) || type == typeof(decimal) || type == typeof(bool) ||
                type == typeof(byte) || type == typeof(sbyte) || type == typeof(short) ||
                type == typeof(ushort) || type == typeof(int) || type == typeof(uint) ||
                type == typeof(long) || type == typeof(ulong) || type == typeof(float) ||
                type == typeof(double) || type == typeof(TimeSpan))
            {
                return true;
            }

            if (type.IsEnum)
                return true;

            return type.IsArray && IsAllowed(type.GetElementType()!);
        }
    }
}
