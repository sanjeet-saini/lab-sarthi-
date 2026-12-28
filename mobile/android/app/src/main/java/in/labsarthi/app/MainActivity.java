package in.labsarthi.app;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.view.View;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(LabMobile.class);
        super.onCreate(state);
        getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
    }
    @Override public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
