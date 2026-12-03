import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.config.Arguments;
import java.nio.file.Path;
import org.openmaptiles.OpenMapTilesProfile;

/** Actual OpenMapTiles OSM layers with public-domain Natural Earth land outlines.
 * Avoids a dependency on the unavailable osmdata.openstreetmap.de ocean download.
 * Land geometry is 1:10m cartographic data; roads and buildings retain OSM detail.
 */
public final class HaitiBasemap {
    public static void main(String[] args) {
        Arguments arguments = Arguments.fromArgs(args);
        Planetiler.create(arguments)
            .addShapefileSource("land", Path.of("data/natural-earth/ne_10m_land.zip"))
            .addOsmSource("osm", Path.of(arguments.getString("osm_path", "Local OSM extract", null)))
            .setProfile(planetiler -> {
                OpenMapTilesProfile profile = new OpenMapTilesProfile(planetiler);
                profile.registerSourceHandler("land", (source, features) -> {
                    if (source.canBePolygon()) {
                        features.polygon("land").setZoomRange(0, 14).setMinPixelSize(0);
                    }
                });
                return profile;
            })
            .setOutput(Path.of(arguments.getString("output", "Output MBTiles file", null)))
            .run();
    }
}
