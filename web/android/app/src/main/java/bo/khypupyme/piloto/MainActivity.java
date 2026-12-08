package bo.khypupyme.piloto;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle estado) {
        registerPlugin(PuentePiloto.class);
        super.onCreate(estado);
    }

    @Override
    protected void onNewIntent(Intent intencion) {
        super.onNewIntent(intencion);
        setIntent(intencion);
    }
}
