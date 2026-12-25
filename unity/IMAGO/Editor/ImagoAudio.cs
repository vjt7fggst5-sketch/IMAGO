using UnityEditor;
using UnityEngine;

namespace Imago.EditorTools
{
    /// <summary>Музыка лежит в памяти сжатой и разворачивается на ходу. По умолчанию Unity распаковывает песню целиком в ту секунду, когда она понадобилась, — в начале боя игра на миг застывала.</summary>
    public class ImagoAudio : AssetPostprocessor
    {
        void OnPreprocessAudio()
        {
            if (!assetPath.StartsWith("Assets/IMAGO/Resources/Audio/")) return;
            var a = (AudioImporter)assetImporter;
            AudioImporterSampleSettings s = a.defaultSampleSettings;
            s.loadType = AudioClipLoadType.CompressedInMemory;
            a.defaultSampleSettings = s;
        }
    }
}
