// netstandard2.0 does not define IsExternalInit, which the C# compiler needs for records.
namespace System.Runtime.CompilerServices
{
    internal static class IsExternalInit
    {
    }
}
