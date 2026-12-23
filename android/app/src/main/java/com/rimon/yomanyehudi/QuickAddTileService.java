package com.rimon.yomanyehudi;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Quick Settings tile: tap opens "quick add"; the subtitle shows the next halachic time
 * (from the data the app publishes for its widgets).
 */
public class QuickAddTileService extends TileService {
    @Override
    public void onStartListening() {
        Tile t = getQsTile();
        if (t == null) return;
        t.setLabel(getString(R.string.tile_quick));
        t.setIcon(Icon.createWithResource(this, R.drawable.ic_tile));
        t.setState(Tile.STATE_INACTIVE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) t.setSubtitle(nextZman());
        t.updateTile();
    }

    private String nextZman() {
        JSONObject data = WidgetUtil.data(this);
        JSONArray z = data != null ? data.optJSONArray("zmanim") : null;
        long now = System.currentTimeMillis();
        if (z != null) for (int i = 0; i < z.length(); i++) {
            JSONObject o = z.optJSONObject(i);
            if (o != null && o.optLong("t") > now) return o.optString("l") + " " + WidgetUtil.hm(o.optLong("t"));
        }
        return getString(R.string.shortcut_quick);
    }

    @Override
    public void onClick() {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("com.rimon.yomanyehudi://quick"), this, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 31, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else {
            startActivityAndCollapseCompat(i);
        }
    }

    @SuppressWarnings("deprecation")
    private void startActivityAndCollapseCompat(Intent i) { startActivityAndCollapse(i); }
}
