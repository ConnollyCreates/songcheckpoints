import pathlib, plistlib, unittest
class TestStandalone(unittest.TestCase):
    def test_only_one_absolute_local_seek(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        path = root / "Shortcuts/Jump 45.plist"
        self.assertTrue(path.exists(), "Missing standalone Jump 45 workflow")
        workflow = plistlib.loads(path.read_bytes())
        self.assertEqual(workflow["WFWorkflowActions"], [{
          "WFWorkflowActionIdentifier":"is.workflow.actions.seek",
          "WFWorkflowActionParameters":{"WFSeekBehavior":"To Time",
            "WFTimeInterval":{"WFSerializationType":"WFQuantityFieldValue",
                              "Value":{"Magnitude":"45","Unit":"sec"}}}}])
        self.assertFalse(workflow.get("WFWorkflowHasShortcutInputVariables"))
    def test_only_numeric_shortcut_input_flows_to_seek(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        path = root / 'Shortcuts/CheckpointSeek.plist'
        workflow = plistlib.loads(path.read_bytes())
        self.assertEqual(workflow['WFWorkflowActions'], [{
            'WFWorkflowActionIdentifier': 'is.workflow.actions.seek',
            'WFWorkflowActionParameters': {
                'WFSeekBehavior': 'To Time',
                'WFTimeInterval': {'WFSerializationType': 'WFQuantityFieldValue',
                    'Value': {'Magnitude': {'Type': 'ExtensionInput'}, 'Unit': 'sec'}}
            }
        }])
        self.assertTrue(workflow.get('WFWorkflowHasShortcutInputVariables'))
        self.assertEqual(workflow['WFWorkflowInputContentItemClasses'], ['WFStringContentItem'])
        self.assertEqual(workflow['WFWorkflowTypes'], [])
if __name__ == "__main__":
    unittest.main()
